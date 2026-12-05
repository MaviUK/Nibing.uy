"use strict";
// Christmas 2026 year in review. Derived solely from the verified private
// per-job snapshot. Never publish these data by a guessable customer ref.
const {validDate,effectiveCleaningStreak}=require("./squeegeeCleaningStreak.js");
const YEAR="2026",MINIMUM=4,DAY=86400000,MAX_AGE=7;
const SKIP_LABELS=Object.freeze({
 not_empty:"Bin not empty",not_out:"Bin not out",empty_or_out:"Not empty / not out",
 access:"Access issue",holiday:"Holiday",weather:"Weather",requested:"Requested skip",
 other:"Other / unspecified"
});
const SKIP_KEYS=Object.keys(SKIP_LABELS);
function verifiedSkipBreakdown(details,expected,asOf){
 if(!Array.isArray(details)||details.length>2500)return null;
 const matched=new Map();
 for(const d of details){
  if(!d||typeof d.jobId!=="string"||!validDate(d.date)||
     !d.date.startsWith(YEAR+"-")||d.date>asOf||!SKIP_KEYS.includes(d.category))return null;
  const key=d.jobId.toLowerCase()+":"+d.date;
  if(matched.has(key))return null;
  matched.set(key,d.category);
 }
 const result={};
 for(const key of SKIP_KEYS)result[key]=0;
 for(const key of expected){
  if(!matched.has(key))return null;
  result[matched.get(key)]++;
 }
 return result;
}
const CLEAN=new Set(["paid_completed_clean","completed_payment_not_verified"]);
const LABEL=/^(?:Black|Brown|Blue|Green)(?: \+ (?:Black|Brown|Blue|Green))*$/;
// A recorded occurrence date and historical service colour are the source
// of truth; do not relabel an old skip with today's subscription colour.
const SKIP_VISIT_LABEL=/^(?:(?:Black|Brown|Blue|Green)(?: \+ (?:Black|Brown|Blue|Green))* (?:bin|bins \(shared job\)|bin job)|Bin not verified)$/;
const MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function formatVisitDate(date){
 return validDate(date)?date.slice(8,10)+" "+MONTHS[Number(date.slice(5,7))-1]+" "+date.slice(0,4):"Date not verified";
}
function recordedSkipVisits(jobs,events,details,expected,asOf){
 const evidence=new Map(),conflicts=new Set();
 if(Array.isArray(details)&&details.length<=2500){
  for(const d of details){
   if(!d||typeof d.jobId!=="string"||!validDate(d.date)||d.date>asOf)continue;
   const key=d.jobId.toLowerCase()+":"+d.date;
   if(!expected.has(key))continue;
   if(evidence.has(key)){conflicts.add(key);continue;}
   evidence.set(key,d);
  }
 }
 const visits=[],seen=new Set();
 for(const e of events){
  if(e.event!=="recorded_skip"||!e.date.startsWith(YEAR+"-"))continue;
  const job=jobs[e.j],key=job.id.toLowerCase()+":"+e.date;
  if(!expected.has(key)||seen.has(key))continue;
  seen.add(key);
  const d=evidence.get(key);
  let label="Bin not verified";
  if(!conflicts.has(key)&&!d?.labelUnverified){
   if(typeof d?.label==="string"&&LABEL.test(d.label)){
    label=d.label+(d.label.includes(" + ")?" bins (shared job)":
     Number.isSafeInteger(d.quantity)&&d.quantity>1?" bins (shared job)":" bin");
   }else if(typeof job.label==="string"&&LABEL.test(job.label)&&!job.label.includes(" + ")){
    // Single-colour historical job, not a claim about an individually
    // identified physical bin or today's service.
    label=job.label+" bin job";
   }
  }
  visits.push({label,date:e.date});
 }
 return visits.sort((a,b)=>a.date.localeCompare(b.date)||a.label.localeCompare(b.label));
}
function ukDay(now){
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",
 year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(now)).map(x=>[x.type,x.value]));
 return p.year+"-"+p.month+"-"+p.day;
}
function bestInYear(events){
 const days=new Map();
 for(const e of events){
  if(!e.date.startsWith(YEAR+"-"))continue;
  const flags=days.get(e.date)||{skip:false,clean:false};
  if(e.event==="recorded_skip")flags.skip=true;
  if(CLEAN.has(e.event))flags.clean=true;
  days.set(e.date,flags);
 }
 let run=0,best=0,last=null;
 for(const [date,{skip,clean}] of [...days].sort(([a],[b])=>a.localeCompare(b))){
  if(skip){run=0;last=null;continue;}
  if(!clean)continue;
  const day=Date.parse(date)/DAY;
  run=last!==null&&day-last<=35?run+1:1;
  last=day;best=Math.max(best,run);
 }
 return best;
}
// 'subscriptions' is a complete independently verified current schedule,
// not an inference from historical occurrences. When absent, the card
// explicitly marks active-job information unavailable, rather than guessing.
// Rows: {customerId,jobId,active,intervalDays,label,quantity?}. quantity
// must be known to claim an individual physical-bin count/perfect award.
function buildYearReview(account,subscriptions,{asOf,now=Date.now(),skipDetails=null}={}){
 if(!account||typeof account.id!=="string"||!Array.isArray(account.jobs)||
    !Array.isArray(account.events)||!validDate(asOf)||!Number.isFinite(now))return null;
 const today=ukDay(now);
 if(!validDate(today)||asOf>today||
    (Date.parse(today)-Date.parse(asOf))/DAY>MAX_AGE||
    !asOf.startsWith(YEAR+"-"))return null;
 const jobs=account.jobs,byJob=jobs.map(()=>[]),jobIds=new Set();
 for(const job of jobs){
  if(!job||typeof job.id!=="string"||jobIds.has(job.id.toLowerCase())||
     !Number.isSafeInteger(job.currentStreak)||job.currentStreak<0)return null;
  jobIds.add(job.id.toLowerCase());
 }
 let cleans=0,skips=0,best=0;
 const skipDays=new Set();
 for(const e of account.events){
  if(!e||!Number.isInteger(e.j)||e.j<0||e.j>=jobs.length||!validDate(e.date)||
     e.date>asOf||(!CLEAN.has(e.event)&&!["recorded_skip","completed_non_bin_service"].includes(e.event)))return null;
  byJob[e.j].push(e);
  if(!LABEL.test(jobs[e.j].label)||!e.date.startsWith(YEAR+"-"))continue;
  if(CLEAN.has(e.event)){
   if(!Number.isSafeInteger(e.quantity)||e.quantity<1||e.quantity>20)return null;
   cleans+=e.quantity;
  }else if(e.event==="recorded_skip"){
   const k=jobs[e.j].id.toLowerCase()+":"+e.date;
   if(!skipDays.has(k)){skipDays.add(k);skips++;}
  }
 }
 const index=new Map(jobs.map((j,i)=>[j.id.toLowerCase(),i]));
 for(let i=0;i<jobs.length;i++){
  if(LABEL.test(jobs[i].label))best=Math.max(best,bestInYear(byJob[i]));
 }
 let rows=[],activeBins=null,activeJobs=null,perfect=false;
 if(Array.isArray(subscriptions)){
  const wanted=subscriptions.filter(s=>s&&
   typeof s.customerId==="string"&&s.customerId.toLowerCase()===account.id.toLowerCase()&&
   s.active===true&&s.intervalDays===28);
  const seen=new Set(),labels=new Map();
  for(const s of wanted){
   if(typeof s.jobId!=="string"||!s.jobId||seen.has(s.jobId.toLowerCase())||!LABEL.test(s.label))return null;
   const id=s.jobId.toLowerCase(),i=index.get(id);
   seen.add(id);
   // Order of colours is immaterial; a changed historical service mix is not.
   // Keep the verified current subscription visible but withhold its streak
   // rather than attributing an old job streak to a different bin.
   const sameColours=i!==undefined && LABEL.test(jobs[i].label) &&
     jobs[i].label.split(" + ").sort().join("|")===s.label.split(" + ").sort().join("|");
   const quantity=Number.isSafeInteger(s.quantity)&&s.quantity>=1&&s.quantity<=20?s.quantity:null;
   const streak=!sameColours?null:Math.min(jobs[i].currentStreak,
     effectiveCleaningStreak(byJob[i],{now}).currentStreak);
   // Grouped services or changing physical quantity are shared job records,
   // never evidence of an independent streak for each individual bin.
   const shared=quantity!==1||s.label.includes(" + ")||
     (i!==undefined&&byJob[i].some(e=>CLEAN.has(e.event)&&e.quantity!==quantity));
   rows.push({label:s.label,streak,quantity,shared});
   labels.set(s.label,(labels.get(s.label)||0)+1);
  }
  const seq=new Map();
  rows=rows.map(row=>{
   const i=(seq.get(row.label)||0)+1;seq.set(row.label,i);
   return {...row,display:row.label+(row.shared?(row.quantity&&row.quantity>1?" x"+row.quantity+" job":" job"):" bin")+
    (labels.get(row.label)>1?" "+i:"")};
  });
  activeJobs=rows.length;
  if(rows.every(r=>r.quantity!==null))activeBins=rows.reduce((n,r)=>n+r.quantity,0);
  // Grouped/multi-bin records cannot prove an individual streak for every
  // physical bin, and no-history jobs must never qualify by default.
  perfect=rows.length>0&&rows.every(r=>!r.shared&&r.streak!==null&&r.streak>=MINIMUM);
 }
 const badge=perfect?"PERFECT CURRENT STREAK":
  best>=12?"CLEAN MACHINE":rows.some(r=>r.streak!==null&&r.streak>=4)?"STREAK STARTER":"THANK YOU";
 const skipBreakdown=verifiedSkipBreakdown(skipDetails,skipDays,asOf);
 const skipVisits=recordedSkipVisits(jobs,account.events,skipDetails,skipDays,asOf);
 return {version:1,asOf,cleans,skips,best,activeBins,activeJobs,rows,perfect,badge,skipBreakdown,skipVisits};
}
module.exports={buildYearReview,bestInYear,YEAR,MAX_AGE,SKIP_LABELS,SKIP_KEYS,SKIP_VISIT_LABEL,formatVisitDate};
