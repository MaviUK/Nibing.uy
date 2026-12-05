const test=require("node:test");
const assert=require("node:assert/strict");
const {buildYearReview}=require("../netlify/functions/lib/christmasYearReview.js");
const {renderYearReview}=require("../netlify/functions/lib/christmasYearReviewPng.js");
const {validReview}=require("../netlify/functions/lib/christmasYearReviewTokens.js");
const {planBatches,renderReviewHtml}=require("../netlify/functions/lib/christmasYearReviewBatches.js");
const uuid=i=>"12345678-1234-4234-8234-"+String(i).padStart(12,"0");
const asOf="2026-12-05",now=Date.parse(asOf+"T12:00:00Z"),customerId=uuid(1),jobId=uuid(2);
const account={id:customerId,ref:"CUS1",email:"fixture@example.invalid",jobs:[{id:jobId,label:"Black",currentStreak:1}],events:[
 {j:0,date:"2026-10-10",event:"recorded_skip",quantity:0},
 {j:0,date:"2026-11-07",event:"recorded_skip",quantity:0},
 {j:0,date:asOf,event:"paid_completed_clean",quantity:1}]};
const jobs=[{customerId,jobId,label:"Black",quantity:1,active:true,intervalDays:28}];
const details=[{jobId,date:"2026-10-10",category:"not_empty",label:"Black",quantity:1},{jobId,date:"2026-11-07",category:"other",label:"Black",quantity:1}];
test("known skip reasons are extracted without retaining arbitrary personal notes",async()=>{
 const {skipCategory,makeScheduleState,acceptScheduleRecord,finishScheduleImport}=await import("../public/christmas-sqg-schedule.mjs");
 assert.equal(skipCategory("Not Empty"),"not_empty");
 assert.equal(skipCategory("Visited but Bin wasn't Empty"),"not_empty");
 assert.equal(skipCategory("Brown Bin wasnt Empty/Out"),"empty_or_out");
 assert.equal(skipCategory("in hospital"),"other");
 assert.equal(skipCategory("storm"),"weather");
 const state=makeScheduleState();
 acceptScheduleRecord(state,{resourceType:"joboccurrences",status:2,customerId,jobId,isoDueDate:"2026-10-10",skipReason:"in hospital"});
 acceptScheduleRecord(state,{resourceType:"customers",state:"active",_id:customerId,jobs:{}});
 const output=finishScheduleImport(state,asOf);
 assert.deepEqual(output.accounts[0].skipDetails,[{jobId,date:"2026-10-10",category:"other"}]);
 assert.doesNotMatch(JSON.stringify(output),/hospital/);
});
test("reasons must match every recorded skip; never infer missing or conflicting reasons",()=>{
 const r=buildYearReview(account,jobs,{asOf,now,skipDetails:details});
 assert.equal(r.skips,2);
 assert.equal(r.skipBreakdown.not_empty,1);
 assert.equal(r.skipBreakdown.other,1);
 assert.ok(validReview(r));
 assert.ok(!validReview({...r,skipBreakdown:{...r.skipBreakdown,other:2}}));
 assert.equal(buildYearReview(account,jobs,{asOf,now,skipDetails:details.slice(0,1)}).skipBreakdown,null);
 assert.equal(buildYearReview(account,jobs,{asOf,now,skipDetails:[...details,details[0]]}).skipBreakdown,null);
 assert.equal(buildYearReview(account,jobs,{asOf,now,skipDetails:[{...details[0],category:"personal note"},details[1]]}).skipBreakdown,null);
 assert.deepEqual(r.skipVisits,[{label:"Black bin",date:"2026-10-10"},{label:"Black bin",date:"2026-11-07"}]);
 assert.ok(renderYearReview(r).readUInt32BE(20)>renderYearReview({...r,skips:0,skipVisits:[]}).readUInt32BE(20));
 assert.ok(!validReview({...r,skipVisits:[{label:"Private note",date:asOf},r.skipVisits[1]]}));
});
test("private batch cards display dated bin visits, not reasons or private source identifiers",()=>{
 const plan=planBatches({version:1,asOf,accounts:[account]},{version:1,asOf,accounts:[{customerId,complete:true,jobs,skipDetails:details}]},{now});
 const html=renderReviewHtml(plan.batches[0].card);
 assert.match(html,/Skipped visits this year/);
 assert.match(html,/Black bin &mdash; 10 Oct 2026/);
 assert.match(html,/Black bin &mdash; 07 Nov 2026/);
 assert.doesNotMatch(html,/Recorded reasons|Bin not empty: 1|Other \/ unspecified/);
 assert.doesNotMatch(html,/fixture@example.invalid|CUS1|12345678/);
});
test("skipped occurrence services preserve historical bin colours and grouped visits",async()=>{
 const {makeScheduleState,acceptScheduleRecord,finishScheduleImport}=await import("../public/christmas-sqg-schedule.mjs");
 const state=makeScheduleState();
 const skip=(date,services)=>({resourceType:"joboccurrences",status:2,customerId,jobId,isoDueDate:date,services});
 acceptScheduleRecord(state,skip("2026-10-10",[{description:"Brown bin",quantity:1}]));
 acceptScheduleRecord(state,skip("2026-11-07",[{description:"Black bin",quantity:2}]));
 acceptScheduleRecord(state,{resourceType:"customers",state:"active",_id:customerId,jobs:{}});
 const skipDetails=finishScheduleImport(state,asOf).accounts[0].skipDetails;
 assert.equal(skipDetails[0].label,"Brown");assert.equal(skipDetails[1].quantity,2);
 const r=buildYearReview(account,jobs,{asOf,now,skipDetails});
 assert.deepEqual(r.skipVisits,[{label:"Brown bin",date:"2026-10-10"},{label:"Black bins (shared job)",date:"2026-11-07"}]);
 assert.ok(validReview(r));
 const conflicting=buildYearReview(account,jobs,{asOf,now,skipDetails:[...skipDetails,skipDetails[0]]});
 assert.equal(conflicting.skipVisits[0].label,"Bin not verified");
 const legacy=buildYearReview(account,jobs,{asOf,now});
 assert.equal(legacy.skipVisits[0].label,"Black bin job");
 const html=renderReviewHtml({...r,skips:0,skipVisits:[]});
 assert.doesNotMatch(html,/Skipped visits this year/);
});
