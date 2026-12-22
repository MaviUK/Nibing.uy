// Owner-only campaign planner. Saves only the verified reduced private schedule; no email delivery or Squeegee writes.
import {getStore} from "@netlify/blobs";
import owner from "./lib/leaderboardOwnerAuth.js";
import csrf from "./lib/leaderboardOwnerCsrf.js";
import hq from "./lib/customerHQ.js";
import history from "./lib/squeegeePreviewBinHistory.js";
import batches from "./lib/christmasYearReviewBatches.js";
import campaign from "./lib/christmasCampaignEmail.js";
import bulk from "./lib/christmasBulkSummary.js";
import names from "./lib/squeegeeLeaderboardNameConsent.js";
import historical from "./lib/squeegeeActiveLeaderboardImport.js";
import scheduleCache from "./lib/christmasYearReviewScheduleStore.js";
const PATH="/leaderboard-admin/christmas-review/batches";
const headers={"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store",
 "Pragma":"no-cache","X-Robots-Tag":"noindex, nofollow, noarchive",
 "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Vary":"Cookie",
 "Content-Security-Policy":"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self' https://raw.githubusercontent.com; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const page=(body,status=200)=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Christmas batch planner</title><style>body{background:#101331;color:white;font:16px/1.6 system-ui,sans-serif;max-width:850px;margin:24px auto;padding:16px}h1,a{color:#ffcf4a}label{display:block;margin:12px 0}textarea{width:100%;box-sizing:border-box;min-height:130px}button{background:#ffcf4a;color:#101331;font-weight:900;padding:12px;border:0;cursor:pointer}section{background:#20284c;padding:16px;margin:16px 0}code{overflow-wrap:anywhere}'+
`.bulk-html-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px}
.bulk-html-heading label{margin:0;font-weight:700}
#copy-bulk-html{background:#94edc4;font-size:16px;min-height:48px;padding:12px 20px}
#copy-bulk-html:focus-visible{outline:3px solid white;outline-offset:3px}
#bulk-copy-status:not(:empty){margin-bottom:8px;color:#fff}
@media(max-width:480px){#copy-bulk-html{width:100%}}`+
'</style><main><p><a href="/leaderboard-admin/christmas-review">Individual preview</a> &middot; <a href="/leaderboard-admin">Owner dashboard</a></p><h1>2026 Christmas batch planner</h1>'+body+'</main><script type="module" src="/christmas-sqg-batch-upload.mjs"></script></html>',{status,headers});
function bulkForm(token,active){
 const state=active?'<p><strong>Bulk email prepared.</strong> '+esc(active.count)+' eligible summaries; '+esc(active.held)+' held or ineligible. Records through '+esc(active.asOf)+'. Expires 1 February 2027.</p><p>Paste the complete HTML into Squeegee once. Squeegee replaces [customerRef] for every recipient. Ineligible references show a generic festive message.</p>'+
  '<div class="bulk-html-heading"><label for="bulk-email-html">Complete bulk email HTML</label>'+
  '<button type="button" id="copy-bulk-html" hidden>COPY HTML</button></div>'+
  '<div id="bulk-copy-status" role="status" aria-live="polite"></div>'+
  '<textarea id="bulk-email-html" readonly rows="12">'+esc(campaign.renderBulkCampaignEmail(active.key))+'</textarea>':'<p>Prepare a fixed, dated set of aggregate summaries from the latest verified history and schedule. Only eligible leaderboard customers who have not opted out are included. Skipped dates, reasons, personal details and payment information are excluded.</p>';
 return '<section><h2>ONE BULK EMAIL FOR ALL CUSTOMERS</h2><p>Subject: Merry Christmas &amp; Happy New Year from NI Bin Guy</p>'+state+
 '<form method="post" action="'+PATH+'" enctype="multipart/form-data"><input type="hidden" name="csrf" value="'+esc(token)+'">'+
 (active?'<p><label><input type="checkbox" name="bulkConfirm" value="yes" required> I understand revoking this campaign makes all its previously sent review images show the generic message.</label></p><button name="action" value="bulk_revoke">REVOKE BULK CAMPAIGN</button>':'<p><label><input type="checkbox" name="bulkConfirm" value="yes" required> I have verified that these aggregate summaries may be shared with this eligible audience. I understand the campaign key is shared across recipients and customer references are not individual authentication; detailed history must stay private.</label></p><button name="action" value="bulk_prepare">PREPARE ONE BULK EMAIL</button>')+
 '</form><p>Nothing is sent automatically. Do not publish or share the campaign HTML outside the intended mailing. The personalised review is shown inside the email, without an extra button. Exact missed visit dates are not included in the shared template because customer references are not private authentication credentials.</p></section>';
}
function form(token){
 return '<section><h2>FULL YEAR IN REVIEW — MISSED BINS AND DATES INSIDE THE EMAIL</h2><p>Generate the complete Christmas HTML with actual dated missed visits printed directly below the four statistics boxes. No View Missed Bin Dates button. Squeegee remains the sender. Use each generated email only for the listed customer or identical-review group.</p><form id="christmas-schedule-form" method="post" action="'+PATH+'" enctype="multipart/form-data"><input type="hidden" name="csrf" value="'+esc(token)+'">'+
 '<details><summary>Optional schedule repair (normally not needed)</summary><label>Current Squeegee backup (.sqg, processed privately on this device)<input type="file" id="christmas-backup" accept=".sqg"></label><label>Or use the prepared four-weekly schedule (JSON, same backup date)<input type="file" id="christmas-schedule-json" name="schedule" accept=".json,application/json"></label><p id="christmas-schedule-status" role="status" aria-live="polite"></p>'+
 '<label><input type="checkbox" name="verified" value="yes"> I confirm this is the current complete backup or schedule, and authorise saving its reduced subscription summary privately for subsequent previews.</label></details>'+
 '<label>Customer reference for full email<input type="text" name="reference" maxlength="30" autocomplete="off"></label><p><button name="action" value="preview">GENERATE FULL EMAIL WITH MISSED BIN DATES</button></p><p><button name="action" value="inspect">COUNT EXACT-REVIEW BATCHES</button></p>'+
 '<p><button name="action" value="download">DOWNLOAD ALL FULL EMAILS BY EXACT-REVIEW GROUP</button></p></form></section>';
}
function summary(plan){
 return '<section><h2>Batch feasibility</h2><p>Data through '+esc(plan.asOf)+'</p>'+
 '<p>Eligible unique email recipients: <strong>'+plan.recipients+'</strong><br>Exact-stat batches: <strong>'+plan.batches.length+'</strong><br>Largest matching batch: <strong>'+(plan.batches[0]?.refs.length||0)+'</strong><br>One-recipient batches: <strong>'+plan.batches.filter(b=>b.refs.length===1).length+'</strong><br>Unverified schedules: <strong>'+plan.unknownSchedules+'</strong><br>Held for review: <strong>'+plan.held.length+'</strong></p>'+
 '<p>Each exported batch includes complete email HTML and may be sent only to its listed recipients. This is an optional manual alternative to a single personalised batch, not a claim that Squeegee can substitute a custom private card token.</p>'+
 (plan.readyForCompleteReviews?'':'<p>Full per-bin reviews are not ready: missing schedule evidence is not assumed to mean zero bins.</p>')+'</section>';
}
export default async function handler(request,context){
 const url=new URL(request.url);
 const scope={hostname:url.hostname,deployContext:context?.deploy?.context,siteId:context?.site?.id};
 const cookie=owner.fromHeader(request.headers.get("cookie"));
 if(!owner.validCookie(cookie,process.env,Date.now(),scope))
  return new Response(null,{status:303,headers:{Location:"/leaderboard-admin","Cache-Control":"no-store"}});
 if(!["GET","POST"].includes(request.method))return page("<p>Method not allowed.</p>",405);
 const token=csrf.tokenForOwnerSession(cookie,process.env);
 try{
  let schedules=null,action="inspect",reference="",bulkConfirm=false;
  if(request.method==="POST"){
   const len=Number(request.headers.get("content-length")||0);
   if(!Number.isFinite(len)||len>2000000)return page("<p>File too large.</p>",413);
   const formData=await request.formData();
   if(!csrf.isAllowedOwnerUpload({cookie,token:formData.get("csrf"),env:process.env,headers:request.headers}))
    return page("<p>Invalid owner session.</p>",403);
   action=formData.get("action");
   reference=String(formData.get("reference")||"").trim();
   bulkConfirm=formData.get("bulkConfirm")==="yes";
   if(!["inspect","download","preview","bulk_prepare","bulk_revoke"].includes(action))return page("<p>Invalid action.</p>",400);
   const file=formData.get("schedule");
   if(file&&typeof file.text==="function"&&file.size>0){
    if(file.size>1700000||formData.get("verified")!=="yes")
     return page("<p>Verify the complete schedule before uploading.</p>"+form(token),400);
    schedules=JSON.parse(await file.text());
   }
  }
  const bulkStore=getStore({name:bulk.STORE,consistency:"strong"});
  if(action==="bulk_revoke"){
   if(!bulkConfirm)return page("<p>Confirm revocation first.</p>"+form(token),400);
   await bulk.revokeCampaign(bulkStore);
   return new Response(null,{status:303,headers:{Location:PATH,"Cache-Control":"no-store"}});
  }
  const savedHistory=await getStore({name:hq.DATA_STORE,consistency:"strong"})
    .getWithMetadata(hq.DATA_KEY,{type:"json",consistency:"strong"});
  const snapshot=savedHistory?.data;
  if(!history.isBinSnapshot(snapshot))
   return page("<p>Import your latest verified per-job backup first.</p>"+form(token),409);
  const privateStore=getStore({name:scheduleCache.STORE,consistency:"strong"});
  const revision=savedHistory?.etag;
  if(schedules!==null){
   try{
    schedules=await scheduleCache.saveSchedule(privateStore,{schedule:schedules,snapshot,revision});
   }catch{
    return page("<p>The subscription schedule could not be saved. Select the complete original Squeegee backup matching the imported history date ("+esc(snapshot.asOf)+"). No customer records or scores changed.</p>"+form(token),409);
   }
  }else{
   schedules=await scheduleCache.loadSchedule(privateStore,{snapshot,revision});
  }
  const scheduleStatus=schedules?
   '<section><strong>Verified schedule saved</strong><p>Backup: '+esc(snapshot.asOf)+'. Select a customer reference without uploading again. The normal Update Leaderboard upload now refreshes this schedule automatically.</p></section>':
   '<section><strong>Current subscriptions not yet saved</strong><p>Use <a href="/leaderboard-admin/upload">Update Leaderboard</a> with your latest complete Squeegee backup. It now updates the Year in Review automatically. Alternatively, use the optional schedule repair below with the backup matching '+esc(snapshot.asOf)+'.</p></section>';
  let activeBulk=await bulk.loadCampaign(bulkStore);
  if(action==="bulk_prepare"){
   if(!bulkConfirm||!schedules)return page("<p>Verify the current schedule and confirm aggregate-summary sharing before preparing the bulk email.</p>"+scheduleStatus+bulkForm(token,activeBulk)+form(token),409);
   if(activeBulk)return page("<p>A campaign is already prepared. Revoke it before preparing a replacement.</p>"+bulkForm(token,activeBulk)+form(token),409);
   const ledger=await getStore({name:names.STORE_NAME,consistency:"strong"}).get(names.KEY,{type:"json",consistency:"strong"});
   try{
    activeBulk=await bulk.publishCampaign(bulkStore,{snapshot,schedules,ledger,eligible:hq.eligibleRankedEmailAccounts(snapshot),canonicalRef:historical.canonicalLegacyRef});
   }catch{return page("<p>Bulk review preparation blocked. Refresh the verified history, schedule and leaderboard eligibility data. No messages sent.</p>"+scheduleStatus+bulkForm(token,null)+form(token),409);}
   return new Response(null,{status:303,headers:{Location:PATH,"Cache-Control":"no-store"}});
  }
  const plan=batches.planBatches(snapshot,schedules);
  if(action==="preview"){
   if(!/^[A-Za-z0-9-]{1,30}$/.test(reference))
    return page("<p>Enter a valid customer reference.</p>"+form(token),400);
   const group=plan.batches.find(b=>b.refs.some(ref=>ref.toLowerCase()===reference.toLowerCase()));
   if(!group)return page("<p>No eligible verified review for that reference.</p>"+form(token),404);
   const ready=group.card.activeBins!==null&&group.card.activeJobs!==null;
   const full=ready?campaign.renderCampaignEmail(group.card):null;
   const copy=full?'<section><h2>Complete Christmas email for '+esc(reference)+'</h2><p>Subject: Merry Christmas &amp; Happy New Year from NI Bin Guy</p><p>The actual missed bin colours and dates are already printed inside the Year in Review; there is no button. Copy this only into a Squeegee message for the selected customer or the exact-review group listed below. Squeegee fills the name and joke reference. Do not send this HTML to other customers.</p><p><strong>Matching customer references:</strong> '+esc(group.refs.join(", "))+'</p><label>Complete email HTML<textarea readonly rows="12">'+esc(full)+'</textarea></label><p><a href="https://nibing.uy/ni-bin-guy-christmas-2026-scene-hd.png" target="_blank" rel="noopener noreferrer">Open original public artwork</a></p></section>':'<section><strong>Complete email blocked until current subscription evidence is verified.</strong></section>';
   return page("<p>Private owner preview for "+esc(reference)+". No messages sent.</p>"+batches.renderReviewHtml(group.card)+copy+
    scheduleStatus+form(token));
  }
  if(action==="download"){
   if(!plan.readyForCompleteReviews)
    return page(scheduleStatus+summary(plan)+"<p>Resolve missing schedules for eligible recipients before exporting full reviews.</p>"+form(token),409);
   const result={version:1,asOf:plan.asOf,recipientCount:plan.recipients,
    heldForReview:plan.held,warning:"PRIVATE OWNER ONLY. Exclude all held references. Send each HTML block only to its listed references. No emails have been sent.",
    batches:plan.batches.map(b=>({id:b.id,refs:b.refs,reviewHtml:batches.renderReviewHtml(b.card),emailHtml:campaign.renderCampaignEmail(b.card)}))};
   return new Response(JSON.stringify(result,null,2),{headers:{...headers,
    "Content-Type":"application/json; charset=utf-8",
    "Content-Disposition":'attachment; filename="NI-Bin-Guy-private-Christmas-batches.json"'}});
  }
  return page(scheduleStatus+bulkForm(token,activeBulk)+'<details><summary>Advanced: private individual reviews and schedule repair</summary>'+form(token)+summary(plan)+'</details>');
 }catch{return page("<p>Could not verify the backup or schedule. No messages sent or records changed.</p>"+form(token),400);}
}
// Netlify discovers function routes statically; keep this path literal.
export const config={path:"/leaderboard-admin/christmas-review/batches",method:["GET","POST"],
 rateLimit:{action:"rate_limit",aggregateBy:"ip",windowSize:60,windowLimit:30}};
