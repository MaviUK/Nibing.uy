"use strict";
const { randomBytes, createHash }=require("node:crypto");
const {buildChristmasAward}=require("./christmasStreakAwards.js");
const {renderStreakCard}=require("./christmasStreakPng.js");
const STORE="n64-christmas-2026-private-mail-cards";
const EXPIRES=Date.parse("2027-02-01T00:00:00Z");
const TOKEN=/^[a-f0-9]{64}$/;
const LABEL=/^(?:Black|Brown|Blue|Green)(?: \+ (?:Black|Brown|Blue|Green))*$/;
const key=token=>"card/"+createHash("sha256").update(token).digest("hex");
const empty=()=>({rows:[],perfect:false});
// Use from a verified owner-only campaign preparation workflow. Caller must
// independently verify active subscriptions and the intended recipient.
// An opaque random bearer URL grants access to this single minimal card;
// never publish the mapping from customer to URL or use it for open tracking.
async function prepareAwardToken({account,subscriptions,asOf,store,now=Date.now()}){
 if(!store || typeof store.setJSON!=="function" || now>=EXPIRES)
  throw Error("christmas_campaign_unavailable");
 const award=buildChristmasAward(account,subscriptions,{asOf,now});
 if(!award.ready)throw Error("christmas_award_source_unverified");
 const rows=award.qualifying.map(({label,display,streak})=>({label,display,streak}));
 // Token and stored value never include customer identity, payment, or history.
 const data={version:1,expires:EXPIRES,rows,perfect:award.perfect};
 if(!validCard(data,now))throw Error("christmas_award_invalid");
 const token=randomBytes(32).toString("hex");
 await store.setJSON(key(token),data);
 return token;
}
function validCard(data,now){
 return data?.version===1 && data.expires===EXPIRES && now<EXPIRES &&
  Array.isArray(data.rows) && data.rows.length<=200 &&
  typeof data.perfect==="boolean" && (!data.perfect||data.rows.length>0) &&
  data.rows.every(row=>row && LABEL.test(row.label) &&
    typeof row.display==="string" && row.display.length<=90 &&
    /^[A-Za-z0-9 +()]+$/.test(row.display) &&
    Number.isSafeInteger(row.streak)&&row.streak>=4&&row.streak<=2000);
}
async function readAwardToken({token,store,now=Date.now()}){
 if(typeof token!=="string"||!TOKEN.test(token)||now>=EXPIRES||!store)return empty();
 try{
  const data=await store.get(key(token),{type:"json",consistency:"strong"});
  return validCard(data,now)?{rows:data.rows,perfect:data.perfect}:empty();
 }catch{return empty();}
}
async function serveAward({method,token,store,now=Date.now()}){
 const headers={"Content-Type":"image/png","Cache-Control":"private, no-store, max-age=0",
  "Netlify-CDN-Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
  "X-Robots-Tag":"noindex, nofollow, noarchive","Referrer-Policy":"no-referrer"};
 if(method!=="GET"&&method!=="HEAD")
  return {statusCode:405,headers:{Allow:"GET, HEAD"},body:"Method not allowed"};
 const card=await readAwardToken({token,store,now});
 return {statusCode:200,headers,isBase64Encoded:true,
  body:method==="HEAD"?"":renderStreakCard(card).toString("base64")};
}
module.exports={STORE,EXPIRES,prepareAwardToken,readAwardToken,serveAward};
