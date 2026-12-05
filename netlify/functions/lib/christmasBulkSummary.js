"use strict";
// Christmas campaign image is a deliberately limited, pseudonymous summary.
// A shared campaign key reduces incidental discovery; it is NOT individual
// authentication. No names, contact details, addresses, visit dates, payment
// details, job IDs, skip reasons or raw history may enter the campaign store.
const crypto=require("node:crypto");
const {buildYearReview}=require("./christmasYearReview.js");
const {validReview,EXPIRES}=require("./christmasYearReviewTokens.js");
const STORE="n64-christmas-2026-bulk-summary-private";
const KEY="active-campaign-v1";
const REF=/^[A-Za-z0-9-]{1,30}$/;
const ACCESS=/^[a-f0-9]{64}$/;
const norm=s=>typeof s==="string"&&REF.test(s.trim())?s.trim().toUpperCase():null;
function refKey(key,ref){return crypto.createHmac("sha256",key).update("christmas-review-v1:"+ref).digest("hex");}
function same(a,b){return typeof a==="string"&&ACCESS.test(a)&&typeof b==="string"&&ACCESS.test(b)&&crypto.timingSafeEqual(Buffer.from(a,"hex"),Buffer.from(b,"hex"));}
function summary(card){
 if(!validReview(card))return null;
 const {version,asOf,cleans,skips,best,activeBins,activeJobs,perfect,badge}=card;
 if(activeBins===null||activeJobs===null)return null;
 // Explicit allowlist. Never spread a private review object into this store.
 const rows=card.rows.map(({label,display,quantity,streak})=>({label,display,quantity,streak}));
 return {version,asOf,cleans,skips,best,activeBins,activeJobs,perfect,badge,rows};
}
function uniqueLedger(ledger,ref,alias){
 if(!Array.isArray(ledger?.records))return null;
 const found=ledger.records.filter(r=>norm(r?.ref)===ref);
 if(found.length!==1)return null;
 const row=found[0];
 return row.alias===alias&&row.consent!=="withdrawn"&&!row.withdrawnAt?row:null;
}
function prepareCampaign({snapshot,schedules,ledger,eligible,canonicalRef,now=Date.now(),accessKey=crypto.randomBytes(32).toString("hex")}){
 if(now>=EXPIRES||!ACCESS.test(accessKey)||!Array.isArray(snapshot?.accounts)||
    !Array.isArray(schedules?.accounts)||schedules.asOf!==snapshot.asOf||
    ledger?.sourceAsOf!==snapshot.asOf||!(eligible?.aliases instanceof Set)||
    typeof canonicalRef!=="function")throw Error("campaign_source_unverified");
 const scheduleById=new Map(schedules.accounts.map(a=>[a.customerId.toLowerCase(),a]));
 const refs=new Map(),emails=new Map();
 for(const a of snapshot.accounts){
  const r=norm(a.ref),e=typeof a.email==="string"?a.email.trim().toLowerCase():"";
  if(r)refs.set(r,(refs.get(r)||0)+1);
  if(e)emails.set(e,(emails.get(e)||0)+1);
 }
 const cards=Object.create(null);
 let count=0,held=0;
 for(const a of snapshot.accounts){
  const ref=norm(a.ref),alias=canonicalRef(a.id),email=typeof a.email==="string"?a.email.trim().toLowerCase():"";
  const row=ref&&uniqueLedger(ledger,ref,alias);
  const saved=typeof a.id==="string"?scheduleById.get(a.id.toLowerCase()):null;
  if(!ref||refs.get(ref)!==1||!email||emails.get(email)!==1||
     !alias||!eligible.aliases.has(alias)||!row||
     row.firstName!==a.firstName||row.town!==a.town||!saved?.complete||
     !Array.isArray(saved.jobs)){held++;continue;}
  const subscriptions=saved.jobs.map(j=>({...j,customerId:a.id}));
  const card=summary(buildYearReview(a,subscriptions,{asOf:snapshot.asOf,now}));
  if(!card){held++;continue;}
  cards[refKey(accessKey,ref)]={alias,card};count++;
 }
 if(!count)throw Error("no_eligible_campaign_summaries");
 return {version:1,key:accessKey,asOf:snapshot.asOf,createdAt:now,expires:EXPIRES,count,held,cards};
}
function active(record,now=Date.now()){
 return record?.version===1&&ACCESS.test(record.key)&&record.expires===EXPIRES&&now<EXPIRES&&record.count>0&&record.cards&&typeof record.cards==="object";
}
async function loadCampaign(store,now=Date.now()){
 const record=await store.get(KEY,{type:"json",consistency:"strong"});
 return active(record,now)?record:null;
}
async function publishCampaign(store,inputs){
 const existing=await loadCampaign(store,inputs.now);
 if(existing)throw Error("revoke_existing_campaign_first");
 const record=prepareCampaign(inputs);
 const saved=await store.setJSON(KEY,record,{onlyIfNew:true});
 if(saved?.modified!==true)throw Error("revoke_existing_campaign_first");
 return record;
}
async function revokeCampaign(store){await store.delete(KEY);}
function lookupSummary(record,{key,ref,ledger,now=Date.now()}){
 const r=norm(ref);
 if(!r||!active(record,now)||!same(record.key,key))return null;
 const entry=record.cards[refKey(key,r)];
 if(!entry||!uniqueLedger(ledger,r,entry.alias))return null;
 // Reapply the allowlist even when reading an already stored record.
 return summary(entry.card);
}
module.exports={STORE,KEY,EXPIRES,prepareCampaign,publishCampaign,loadCampaign,revokeCampaign,lookupSummary,summary};
