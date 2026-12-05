"use strict";
const {randomBytes,createHash}=require("node:crypto");
const {buildYearReview,SKIP_KEYS,SKIP_VISIT_LABEL}=require("./christmasYearReview.js");
const {validDate}=require("./squeegeeCleaningStreak.js");
const {renderYearReview}=require("./christmasYearReviewPng.js");
const STORE="n64-christmas-2026-year-review-private";
const EXPIRES=Date.parse("2027-02-01T00:00:00Z");
const TOKEN=/^[a-f0-9]{64}$/;
const LABEL=/^(?:Black|Brown|Blue|Green)(?: \+ (?:Black|Brown|Blue|Green))*$/;
const key=t=>"review/"+createHash("sha256").update(t).digest("hex");
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000;
function validReview(r){
 if(!r||r.version!==1||!/^2026-\d{2}-\d{2}$/.test(r.asOf)||
    !count(r.cleans)||!count(r.skips)||!count(r.best)||
    !(r.activeBins===null||count(r.activeBins))||
    !(r.activeJobs===null||count(r.activeJobs))||
    !Array.isArray(r.rows)||r.rows.length>50||
    typeof r.perfect!=="boolean"||
    !["PERFECT CURRENT STREAK","PERFECT STREAK","CLEAN MACHINE","STREAK STARTER","THANK YOU"].includes(r.badge))return false;
 if(r.skipBreakdown!=null){
  const b=r.skipBreakdown;
  if(typeof b!=="object"||Array.isArray(b)||Object.keys(b).length!==SKIP_KEYS.length||
     !SKIP_KEYS.every(k=>count(b[k]))||SKIP_KEYS.reduce((n,k)=>n+b[k],0)!==r.skips)return false;
 }
 // Older tokens without visit details remain valid; newly prepared cards
 // must contain one validated, identity-free row per recorded skip.
 if(r.skipVisits!=null&&(!Array.isArray(r.skipVisits)||r.skipVisits.length!==r.skips||
    r.skipVisits.length>2500||!r.skipVisits.every(v=>v&&
     Object.keys(v).length===2&&typeof v.label==="string"&&SKIP_VISIT_LABEL.test(v.label)&&
     validDate(v.date)&&v.date.startsWith("2026-")&&v.date<=r.asOf)))return false;
 return r.rows.every(row=>row&&LABEL.test(row.label)&&
  typeof row.display==="string"&&/^[A-Za-z0-9 +()]{1,90}$/.test(row.display)&&
  (row.streak===null||count(row.streak))&&
  (row.quantity===null||(count(row.quantity)&&row.quantity>=1&&row.quantity<=20)));
}
// Only an authorised campaign-preparation caller may issue a token after
// verifying the recipient and the current schedule. This stores summary
// data only, without customer refs, email addresses, job IDs or raw visits.
async function prepareReview({account,subscriptions,asOf,store,now=Date.now(),skipDetails=null}){
 if(!store||now>=EXPIRES)throw Error("campaign_unavailable");
 const card=buildYearReview(account,subscriptions,{asOf,now,skipDetails});
 if(!validReview(card))throw Error("review_unverified");
 const token=randomBytes(32).toString("hex");
 await store.setJSON(key(token),{expires:EXPIRES,card});
 return {token,card};
}
async function readReview({token,store,now=Date.now()}){
 if(typeof token!=="string"||!TOKEN.test(token)||!store||now>=EXPIRES)return null;
 try{
  const record=await store.get(key(token),{type:"json",consistency:"strong"});
  return record?.expires===EXPIRES&&validReview(record.card)?record.card:null;
 }catch{return null;}
}
async function serveReview({method,token,store,now=Date.now()}){
 const headers={"Content-Type":"image/png","Cache-Control":"private, no-store, max-age=0",
  "Netlify-CDN-Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
  "X-Robots-Tag":"noindex, nofollow, noarchive","Referrer-Policy":"no-referrer"};
 if(method!=="GET"&&method!=="HEAD")return {statusCode:405,headers:{Allow:"GET, HEAD"},body:""};
 const card=await readReview({token,store,now});
 return {statusCode:200,headers,isBase64Encoded:true,
  body:method==="HEAD"?"":renderYearReview(card,{detailedGrid:true}).toString("base64")};
}
module.exports={STORE,EXPIRES,validReview,prepareReview,readReview,serveReview};
