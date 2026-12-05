"use strict";
// Prepare exact-stat cohorts for manual Squeegee batch messages. No email
// delivery, public customer lookup, secret URL, or write to Squeegee.
// A cohort's HTML may be sent ONLY to the customer references in that cohort.
const {buildYearReview,formatVisitDate}=require("./christmasYearReview.js");
const {validDate}=require("./squeegeeCleaningStreak.js");
const REF=/^[A-Za-z0-9-]{1,30}$/;
const EMAIL=/^[^\s@]{1,80}@[^\s@]{1,160}\.[^\s@]{2,24}$/;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const LABEL=/^(?:Black|Brown|Blue|Green)(?: \+ (?:Black|Brown|Blue|Green))*$/;
const MARKER="<!-- NI_BIN_GUY_YEAR_REVIEW -->";
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const cleanEmail=e=>typeof e==="string"&&EMAIL.test(e.trim().toLowerCase())?e.trim().toLowerCase():null;
// A complete schedule export must be independently verified and match the
// snapshot date. An absent account is UNKNOWN, not an empty active schedule.
function parseSchedules(value,snapshot){
 if(value===null||value===undefined)return null;
 if(value.version!==1||value.asOf!==snapshot.asOf||
    !Array.isArray(value.accounts)||value.accounts.length>5000)
  throw Error("schedule_source_mismatch");
 const known=new Set(snapshot.accounts.map(a=>a.id.toLowerCase()));
 const schedules=new Map(),globalJobs=new Set();
 for(const a of value.accounts){
  if(!a||typeof a.customerId!=="string"||!UUID.test(a.customerId)||
     !known.has(a.customerId.toLowerCase())||a.complete!==true||
     schedules.has(a.customerId.toLowerCase())||!Array.isArray(a.jobs)||
     a.jobs.length>50)throw Error("invalid_complete_schedule_account");
  const id=a.customerId.toLowerCase();
  const rows=a.jobs.map(j=>{
   if(!j||typeof j.jobId!=="string"||!UUID.test(j.jobId)||
      globalJobs.has(j.jobId.toLowerCase())||!LABEL.test(j.label)||
      !Number.isSafeInteger(j.quantity)||j.quantity<1||j.quantity>20||
      j.active!==true||j.intervalDays!==28)throw Error("invalid_active_four_weekly_job");
   globalJobs.add(j.jobId.toLowerCase());
   return {customerId:id,jobId:j.jobId.toLowerCase(),label:j.label,
    quantity:j.quantity,active:true,intervalDays:28};
  });
  schedules.set(id,rows);
 }
 return schedules;
}
function planBatches(snapshot,scheduleExport=null,{now=Date.now()}={}){
 if(snapshot?.version!==1||!validDate(snapshot.asOf)||
    !Array.isArray(snapshot.accounts)||snapshot.accounts.length>5000)
  throw Error("invalid_private_snapshot");
 const schedules=parseSchedules(scheduleExport,snapshot);
 const skipDetailsByAccount=new Map((scheduleExport?.accounts||[]).map(a=>[a.customerId.toLowerCase(),a.skipDetails]));
 const counts=new Map(),refs=new Map();
 for(const a of snapshot.accounts){
  const e=cleanEmail(a?.email);
  if(e)counts.set(e,(counts.get(e)||0)+1);
  const ref=String(a?.ref||"").toUpperCase();
  refs.set(ref,(refs.get(ref)||0)+1);
 }
 const groups=new Map(),held=[];
 let unknownSchedules=0,recipients=0;
 for(const a of snapshot.accounts){
  const e=cleanEmail(a?.email),ref=String(a?.ref||"");
  if(!e||!REF.test(ref)||counts.get(e)!==1||refs.get(ref.toUpperCase())!==1||
     typeof a.id!=="string"){
   held.push({ref:REF.test(ref)?ref:null,reason:"email_or_reference_not_unique"});
   continue;
  }
  const subscription=schedules?.get(a.id.toLowerCase())??null;
  const card=buildYearReview(a,subscription,{asOf:snapshot.asOf,now,skipDetails:skipDetailsByAccount.get(a.id.toLowerCase())});
  if(!card){held.push({ref,reason:"review_not_verified"});continue;}
  // Serialize the exact rendered summary, with deterministic row order.
  // Never combine customers with merely similar statistics.
  const ordered=[...card.rows].sort((a,b)=>a.display.localeCompare(b.display));
  const {skipBreakdown,...displayedCard}=card;
  const summary={...displayedCard,rows:ordered};
  const key=JSON.stringify(summary);
  let group=groups.get(key);
  if(!group){group={card:summary,refs:[]};groups.set(key,group);}
  group.refs.push(ref);
  if(subscription===null)unknownSchedules++;
  recipients++;
 }
 const batches=[...groups.values()].sort((a,b)=>b.refs.length-a.refs.length||
  a.refs[0].localeCompare(b.refs[0])).map((g,i)=>({...g,id:i+1,refs:g.refs.sort()}));
 return {asOf:snapshot.asOf,recipients,unknownSchedules,held,batches,
  readyForCompleteReviews:recipients>0&&unknownSchedules===0};
}
// Identical stats can be inlined instead of relying on external images.
// No names, addresses, email addresses, refs or customer links in the block.
function renderReviewHtml(card){
 const cell=(label,value,unit="")=>'<td width="50%" align="center" bgcolor="#20284c" style="padding:16px 7px;background-color:#20284c;border:3px solid #101331;color:#b2d3f4;font:700 12px/17px Arial,sans-serif">'+esc(label)+'<div style="font:900 34px/42px Arial,sans-serif;color:#ffcf4a">'+esc(value)+'</div>'+esc(unit)+'</td>';
 const stripes={Black:"#8290a0",Brown:"#ba895c",Blue:"#5a9cec",Green:"#55bb80"};
 const rows=card.rows.map(r=>'<tr><td width="8" bgcolor="'+(stripes[r.label]||"#a9c3de")+'"></td><td bgcolor="#20284c" style="padding:13px;color:#fff;font:700 16px Arial,sans-serif">'+esc(r.display)+'</td><td align="right" bgcolor="#20284c" style="padding:13px;color:#ffcf4a;font:700 16px Arial,sans-serif">'+esc(r.streak===null?"Not verified":r.streak+" cleans")+'</td></tr><tr><td colspan="3" height="4" style="font-size:0;line-height:0">&nbsp;</td></tr>').join("");
 const visits=card.skips>0?'<tr><td style="padding:13px 15px;background-color:#20284c;color:#dceaff;font:14px/21px Arial,sans-serif"><strong style="color:#fff">Skipped visits this year</strong><br>'+((card.skipVisits||[]).length?card.skipVisits.map(v=>esc(v.label)+' &mdash; '+esc(formatVisitDate(v.date))).join('<br>'):'Bin and date details not verified')+'</td></tr>':"";
 return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#101331" style="margin:20px 0;background-color:#101331;border:3px solid #101331">'+
 '<tr><td align="center" bgcolor="#ffcf4a" style="padding:15px 8px;background-color:#ffcf4a;color:#101331;font:900 20px/25px Arial,sans-serif">YOUR 2026 YEAR IN REVIEW</td></tr>'+
 '<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed"><tr>'+cell("BIN CLEANS COMPLETED",card.cleans)+cell("RECORDED SKIPPED VISITS",card.skips)+'</tr><tr>'+cell("BEST STREAK IN 2026",card.best,"cleans")+cell("ACTIVE FOUR-WEEKLY BINS",card.activeBins===null?"Not verified":card.activeBins,card.activeBins===null?"":"bins")+'</tr></table></td></tr>'+visits+
 '<tr><td align="center" style="padding:15px 8px;color:#fff;font:900 15px/20px Arial,sans-serif">CURRENT STREAKS BY BIN</td></tr>'+
 (rows?'<tr><td><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">'+rows+'</table></td></tr>':'<tr><td align="center" style="padding:15px;color:#b2d3f4;font:14px Arial,sans-serif">'+(card.activeJobs===null?"Current subscriptions not verified":"No active four-weekly jobs")+'</td></tr>')+
 '<tr><td align="center" bgcolor="#176344" style="padding:18px 9px;background-color:#176344;color:#ffcf4a;font:900 20px/25px Arial,sans-serif">&#9733; '+esc(card.perfect?"PERFECT CURRENT STREAK":card.badge)+' &#9733;</td></tr>'+
 '<tr><td align="center" style="padding:13px;color:#fff;font:14px/20px Arial,sans-serif">KEEP IT GOING IN 2027!<div style="font-size:11px;color:#b2d3f4;margin-top:6px">Verified records through '+esc(card.asOf)+'</div></td></tr></table>';
}
function mergeTemplate(template,card){
 if(typeof template!=="string"||template.length>250000||
    template.split(MARKER).length!==2)throw Error("template_requires_one_review_marker");
 return template.replace(MARKER,renderReviewHtml(card));
}
module.exports={MARKER,planBatches,parseSchedules,renderReviewHtml,mergeTemplate};
