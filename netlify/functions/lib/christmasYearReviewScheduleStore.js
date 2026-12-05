"use strict";
// Private campaign schedule cache. Bind the reduced schedule to the exact
// imported history blob revision, not merely its date. A new import (even
// on the same day) must not silently reuse old active subscriptions.
const {parseSchedules}=require("./christmasYearReviewBatches.js");
const {SKIP_KEYS}=require("./christmasYearReview.js");
const {validDate}=require("./squeegeeCleaningStreak.js");
const STORE="n64-christmas-2026-private-schedule";
const KEY="current-verified-schedule-v1";
const EXPIRY=Date.parse("2027-02-01T00:00:00Z");
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const LABEL=/^(?:Black|Brown|Blue|Green)(?: \+ (?:Black|Brown|Blue|Green))*$/;
function revisionOk(revision){return typeof revision==="string"&&revision.length>0&&revision.length<=256;}
function cleanSchedule(value,snapshot){
 const schedules=parseSchedules(value,snapshot);
 if(!schedules||schedules.size!==snapshot.accounts.length)
  throw Error("incomplete_schedule");
 const accounts=value.accounts.map(a=>{
  const id=a.customerId.toLowerCase();
  const jobs=schedules.get(id).map(({jobId,label,quantity})=>({jobId,label,quantity,active:true,intervalDays:28}));
  let skipDetails;
  if(a.skipDetails!==undefined){
   if(!Array.isArray(a.skipDetails)||a.skipDetails.length>2500)
    throw Error("invalid_skip_details");
   const seen=new Set();
   skipDetails=a.skipDetails.map(d=>{
    if(!d||typeof d.jobId!=="string"||!UUID.test(d.jobId)||
      !validDate(d.date)||!d.date.startsWith("2026-")||d.date>snapshot.asOf||
      !SKIP_KEYS.includes(d.category))throw Error("invalid_skip_detail");
    const jobId=d.jobId.toLowerCase(),key=jobId+":"+d.date;
    if(seen.has(key))throw Error("duplicate_skip_detail");
    seen.add(key);
    const row={jobId,date:d.date,category:d.category};
    if(d.labelUnverified===true)row.labelUnverified=true;
    else if(typeof d.label==="string"&&LABEL.test(d.label)){
     if(!Number.isSafeInteger(d.quantity)||d.quantity<1||d.quantity>20)
      throw Error("invalid_skip_quantity");
     row.label=d.label;row.quantity=d.quantity;
    }
    return row;
   });
  }
  return {customerId:id,complete:true,jobs,...(skipDetails===undefined?{}:{skipDetails})};
 });
 return {version:1,asOf:snapshot.asOf,accounts};
}
async function saveSchedule(store,{schedule,snapshot,revision,now=Date.now()}){
 if(!revisionOk(revision)||!Number.isFinite(now)||now>=EXPIRY)
  throw Error("schedule_storage_unavailable");
 const clean=cleanSchedule(schedule,snapshot);
 await store.setJSON(KEY,{version:1,revision,expires:EXPIRY,schedule:clean});
 return clean;
}
async function loadSchedule(store,{snapshot,revision,now=Date.now()}){
 if(!revisionOk(revision)||!Number.isFinite(now)||now>=EXPIRY)return null;
 const entry=await store.get(KEY,{type:"json",consistency:"strong"});
 if(!entry||entry.version!==1||entry.revision!==revision||
    entry.expires!==EXPIRY)return null;
 try{return cleanSchedule(entry.schedule,snapshot);}catch{return null;}
}
module.exports={STORE,KEY,EXPIRY,cleanSchedule,saveSchedule,loadSchedule};
