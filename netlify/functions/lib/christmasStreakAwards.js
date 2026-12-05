"use strict";
// Private Christmas mail preparation only. Never expose a lookup by customer
// reference, name or other guessable token. No Squeegee writes or public route.
const { effectiveCleaningStreak, validDate } = require("./squeegeeCleaningStreak.js");
const COLOURS = { Black:"#43495a", Brown:"#996446", Blue:"#307bd8", Green:"#28864a" };
const LABEL = /^(?:Black|Brown|Blue|Green)(?: \+ (?:Black|Brown|Blue|Green))*$/;
const DAY = 86400000;
const MINIMUM = 4;
const MAX_SOURCE_AGE_DAYS = 7;
function ukDay(now) {
  const parts = new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",
    year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(now));
  const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return p.year+"-"+p.month+"-"+p.day;
}
function empty(ready=false){return {ready,subscribedBins:0,qualifying:[],perfect:false};}
// subscriptions MUST originate from a current verified active-job export.
// Expected normalized evidence: customerId, jobId, active, intervalDays.
// It is intentionally not inferred from a label, historical payment, or price.
function buildChristmasAward(account, subscriptions, {asOf,now=Date.now()}={}) {
  if(!account || typeof account.id!=="string" ||
     !Array.isArray(account.jobs) || !Array.isArray(account.events) ||
     !Array.isArray(subscriptions) || !validDate(asOf) ||
     !Number.isFinite(now))return empty();
  const today=ukDay(now);
  if(!validDate(today) || asOf>today ||
     (Date.parse(today)-Date.parse(asOf))/DAY>MAX_SOURCE_AGE_DAYS)return empty();
  const id=account.id.toLowerCase();
  const active = subscriptions.filter(s=>s &&
    typeof s.customerId==="string" && s.customerId.toLowerCase()===id &&
    s.active===true && s.intervalDays===28);
  if(!active.length)return empty(true);
  const ids = new Set();
  for(const s of active){
    if(typeof s.jobId!=="string" || !s.jobId ||
       ids.has(s.jobId.toLowerCase()))return empty();
    ids.add(s.jobId.toLowerCase());
  }
  const seen=new Set(), rows=[];
  for(let index=0;index<account.jobs.length;index++){
    const job=account.jobs[index];
    if(!job || typeof job.id!=="string")continue;
    const jobId=job.id.toLowerCase();
    if(!ids.has(jobId))continue;
    if(seen.has(jobId))return empty();
    seen.add(jobId);
    // Grouped legacy jobs can show a shared streak but cannot be interpreted
    // as independently verified physical bins or counted as a perfect award.
    const label=typeof job.label==="string" && LABEL.test(job.label)?job.label:null;
    if(!label || !Number.isSafeInteger(job.currentStreak) || job.currentStreak<0)
      continue;
    const events=account.events.filter(e=>e?.j===index && validDate(e.date) && e.date<=asOf);
    const actual=effectiveCleaningStreak(events,{now});
    const streak=Math.min(job.currentStreak,actual.currentStreak);
    rows.push({label,streak,grouped:label.includes(" + ")});
  }
  const totalByLabel=new Map(),seq=new Map();
  for(const row of rows)totalByLabel.set(row.label,(totalByLabel.get(row.label)||0)+1);
  const qualifying=rows.map(row=>{
    const n=(seq.get(row.label)||0)+1;seq.set(row.label,n);
    const display=row.label+(row.grouped?" bins (shared job)":" bin")+
      (totalByLabel.get(row.label)>1?" "+n:"");
    return {...row,display};
  }).filter(row=>row.streak>=MINIMUM);
  return {
    ready:seen.size===ids.size && rows.length===ids.size,
    subscribedBins:ids.size,
    qualifying,
    perfect:seen.size===ids.size && rows.length===ids.size &&
      qualifying.length===ids.size && rows.every(row=>!row.grouped)
  };
}
// Server-side HTML fragment for the intended recipient, not a dynamic URL.
// The caller must verify recipient/account matching before inserting it.
function renderChristmasAward(award){
  if(!award?.ready || !Array.isArray(award.qualifying) || !award.qualifying.length)
    return "";
  const rows=award.qualifying.map(row=>{
    const color=COLOURS[row.label]||"#59637a";
    return '<tr><td style="padding:12px;border-bottom:2px solid #101331;color:#fff;background:#20284c;font:700 15px Arial,sans-serif"><span style="display:inline-block;width:12px;height:12px;background:'+color+';border:2px solid #fff;margin-right:7px"></span>'+row.display+'</td><td align="right" style="padding:12px;border-bottom:2px solid #101331;color:#ffcf4a;background:#20284c;font:700 16px Arial,sans-serif">'+row.streak+' cleans</td></tr>';
  }).join("");
  return '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#101331;border:3px solid #101331;margin:16px 0"><tr><td colspan="2" align="center" style="padding:12px;background:#ffcf4a;color:#101331;font:700 13px Courier New,monospace">ACHIEVEMENT UNLOCKED</td></tr><tr><td colspan="2" align="center" style="padding:17px 10px;color:#ffcf4a;font:700 23px Arial,sans-serif">CONGRATULATIONS! YOU&#39;RE ON A STREAK!</td></tr>'+rows+
    (award.perfect?'<tr><td colspan="2" align="center" style="padding:12px;color:#86e4ac;font:700 15px Arial,sans-serif">PERFECT STREAK! Every subscribed bin qualifies.</td></tr>':'')+
    '<tr><td colspan="2" align="center" style="padding:15px;color:#fff;font:14px Arial,sans-serif">Keep your streak alive in 2027!</td></tr></table>';
}
module.exports={buildChristmasAward,renderChristmasAward,MINIMUM,MAX_SOURCE_AGE_DAYS};
