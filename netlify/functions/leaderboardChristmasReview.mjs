// Owner-only preparation page. No outbound messaging, no Squeegee writes,
// no raw snapshot exposed to the browser. A signed owner session plus CSRF
// token is required for generating a card. The owner reviews the intended
// recipient and confirms independently verified active subscription input.
import {getStore} from "@netlify/blobs";
import owner from "./lib/leaderboardOwnerAuth.js";
import csrf from "./lib/leaderboardOwnerCsrf.js";
import hq from "./lib/customerHQ.js";
import history from "./lib/squeegeePreviewBinHistory.js";
import review from "./lib/christmasYearReview.js";
import png from "./lib/christmasYearReviewPng.js";
import tokens from "./lib/christmasYearReviewTokens.js";
import campaign from "./lib/christmasCampaignEmail.js";
import scheduleCache from "./lib/christmasYearReviewScheduleStore.js";

const PATH="/leaderboard-admin/christmas-review";
const ORIGIN="https://nibing.uy";
const HEADERS={"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store",
 "Pragma":"no-cache","X-Robots-Tag":"noindex, nofollow, noarchive",
 "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Vary":"Cookie",
 "Content-Security-Policy":"default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const page=(body,status=200)=>new Response('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NI Bin Guy Christmas review</title><style>body{background:#101331;color:#fff;font:16px/1.5 system-ui,sans-serif;max-width:720px;margin:25px auto;padding:12px}a{color:#ffcf4a}label{display:block;margin:12px 0}input:not([type=checkbox]),textarea{box-sizing:border-box;width:100%;padding:12px;font:inherit}button{padding:12px;background:#ffcf4a;color:#101331;font-weight:900;border:0;cursor:pointer}img{display:block;max-width:100%;height:auto}h1{color:#ffcf4a}code{overflow-wrap:anywhere}textarea{min-height:120px}.note{color:#b2d3f4}</style><main><p><a href="/leaderboard-admin">Back to owner dashboard</a></p><h1>2026 Year in Review</h1>'+body+'</main></html>',{status,headers:HEADERS});
function form(token,ref=""){
 return '<p>Prepare an individual Christmas email card using the latest verified private history. No emails are sent.</p><p><a href="/leaderboard-admin/christmas-review/batches">Prepare one personalised bulk email</a></p>'+
  '<form method="post" action="'+PATH+'"><input type="hidden" name="csrf" value="'+esc(token)+'">'+
  '<label>Customer reference<input name="ref" required maxlength="30" value="'+esc(ref)+'"></label>'+
  '<label>Optional verified job-list override (normally leave blank)<textarea name="schedule" placeholder=\'[{"jobId":"verified job UUID","label":"Black","quantity":1}]\'></textarea></label>'+
  '<p class="note">The normal Update Leaderboard upload supplies the saved current schedule automatically. Only enter a manual override if the complete current list has been independently verified. [] means verified none.</p>'+
  '<label><input type="checkbox" name="verified" value="yes"> I have verified the complete active schedule for this customer (required if entered).</label>'+
  '<p><button name="action" value="preview">PREVIEW REVIEW</button></p>'+
  '<label><input type="checkbox" name="recipient" value="yes"> I have verified the intended email recipient and am authorising creation of an individual private image link.</label>'+
  '<button name="action" value="issue">PREPARE PRIVATE EMAIL IMAGE</button></form>';
}
function scheduleFor(raw,account,verified){
 if(!String(raw||"").trim())return null;
 if(!verified)throw Error("verify_schedule");
 const rows=JSON.parse(raw);
 if(!Array.isArray(rows)||rows.length>50)throw Error("bad_schedule");
 const ids=new Set();
 return rows.map(s=>{
  if(!s||typeof s.jobId!=="string"||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s.jobId)||
   ids.has(s.jobId.toLowerCase())||typeof s.label!=="string"||
   !/^(?:Black|Brown|Blue|Green)(?: \+ (?:Black|Brown|Blue|Green))*$/.test(s.label)||
   !Number.isSafeInteger(s.quantity)||s.quantity<1||s.quantity>20)throw Error("bad_job");
  ids.add(s.jobId.toLowerCase());
  return {customerId:account.id,jobId:s.jobId,label:s.label,quantity:s.quantity,active:true,intervalDays:28};
 });
}
export default async function handler(request,context){
 const url=new URL(request.url),scope={hostname:url.hostname,deployContext:context?.deploy?.context,siteId:context?.site?.id};
 const cookie=owner.fromHeader(request.headers.get("cookie"));
 if(!owner.validCookie(cookie,process.env,Date.now(),scope))
  return new Response(null,{status:303,headers:{Location:"/leaderboard-admin","Cache-Control":"no-store"}});
 const token=csrf.tokenForOwnerSession(cookie,process.env);
 if(request.method==="GET")return page(form(token));
 if(request.method!=="POST")return page("<p>Method not allowed.</p>",405);
 try{
  const len=Number(request.headers.get("content-length")||0);
  if(!Number.isFinite(len)||len>50000)return page("<p>Form too large.</p>",413);
  const raw=await request.text();
  if(raw.length>50000)return page("<p>Form too large.</p>",413);
  const b=new URLSearchParams(raw);
  if(!csrf.isAllowedOwnerUpload({cookie,token:b.get("csrf"),env:process.env,headers:request.headers}))
   return page("<p>Invalid owner session. Reload the page.</p>",403);
  const ref=b.get("ref")||"";
  if(!/^[A-Za-z0-9-]{1,30}$/.test(ref))return page("<p>Invalid reference.</p>"+form(token),400);
  const savedHistory=await getStore({name:hq.DATA_STORE,consistency:"strong"}).getWithMetadata(hq.DATA_KEY,{type:"json",consistency:"strong"});
  const snapshot=savedHistory?.data;
  if(!history.isBinSnapshot(snapshot))return page("<p>Import a verified per-job backup first.</p>"+form(token),409);
  const accounts=snapshot.accounts.filter(a=>String(a.ref).toLowerCase()===ref.toLowerCase());
  if(accounts.length!==1)return page("<p>No uniquely matching account in the imported history.</p>"+form(token),404);
  const account=accounts[0];
  let subscriptions=scheduleFor(b.get("schedule"),account,b.get("verified")==="yes"),skipDetails=null;
  if(subscriptions===null){
   const savedSchedule=await scheduleCache.loadSchedule(getStore({name:scheduleCache.STORE,consistency:"strong"}),{snapshot,revision:savedHistory?.etag});
   const match=savedSchedule?.accounts.find(a=>a.customerId===account.id.toLowerCase());
   if(match){subscriptions=match.jobs.map(j=>({...j,customerId:account.id}));skipDetails=match.skipDetails??null;}
  }
  const args={account,subscriptions,asOf:snapshot.asOf,skipDetails};
  const card=review.buildYearReview(account,subscriptions,args);
  if(!tokens.validReview(card))return page("<p>Review unavailable. Refresh the backup or verify the schedule.</p>"+form(token,ref),409);
  const image='<img alt="Private 2026 Year in Review preview" src="data:image/png;base64,'+png.renderYearReview(card,{detailedGrid:true}).toString("base64")+'">';
  let result="";
  if(b.get("action")==="issue"){
   if(b.get("recipient")!=="yes"||!hq.accountForEmail(snapshot,account.email)||hq.accountForEmail(snapshot,account.email).id!==account.id)
    return page("<p>Verify the intended unique email recipient before issuing a private link.</p>"+form(token,ref),400);
   const store=getStore({name:tokens.STORE,consistency:"strong"});
   const prepared=await tokens.prepareReview({...args,store});
   const src=ORIGIN+"/api/christmas-year-review?token="+prepared.token;
   const html='<img src="'+src+'" alt="Your NI Bin Guy 2026 Year in Review" width="618" style="display:block;width:100%;max-width:618px;height:auto;border:0;">';
   result='<p>Private image prepared for this recipient only. Do not paste this specific token into a bulk template.</p><label>Individual email HTML<textarea readonly>'+esc(html)+'</textarea></label><label>Complete Christmas email HTML for this recipient only<textarea readonly rows="12">'+esc(campaign.renderPrivateCampaignEmail(prepared.token))+'</textarea></label><p class="note">The image link is a bearer credential and expires 1 February 2027. No email was sent.</p>';
  }else if(b.get("action")!=="preview")return page("<p>Invalid action.</p>",400);
  return page('<p>Private owner preview: '+esc(account.ref)+' &middot; recorded through '+esc(snapshot.asOf)+'</p>'+image+result+form(token,ref));
 }catch{return page("<p>Could not verify the review or schedule. No email was sent.</p>"+form(token),400);}
}
// Netlify discovers function routes statically; keep this path literal.
export const config={path:"/leaderboard-admin/christmas-review",method:["GET","POST"],
 rateLimit:{action:"rate_limit",aggregateBy:"ip",windowSize:60,windowLimit:40}};
