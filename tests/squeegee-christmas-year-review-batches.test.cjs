const test=require("node:test");
const assert=require("node:assert/strict");
const {planBatches,parseSchedules,mergeTemplate,MARKER}=require("../netlify/functions/lib/christmasYearReviewBatches.js");
const asOf="2026-12-05",now=Date.parse(asOf+"T12:00:00Z");
const uuid=i=>"12345678-1234-4234-8234-"+String(i).padStart(12,"0");
function account(i,n=4){
 const dates=["2026-09-12","2026-10-10","2026-11-07","2026-12-05"].slice(-n);
 return {id:uuid(i),ref:"CUS"+i,email:"example"+i+"@example.invalid",
 jobs:[{id:uuid(i+100),label:"Black",currentStreak:n}],
 events:dates.map(date=>({date,j:0,event:"paid_completed_clean",quantity:1}))};
}
const snapshot={version:1,asOf,accounts:[account(1),account(2),account(3,3)]};
const schedules={version:1,asOf,accounts:snapshot.accounts.map(a=>({
 customerId:a.id,complete:true,jobs:[{jobId:a.jobs[0].id,label:"Black",quantity:1,active:true,intervalDays:28}]}))};
test("identical complete reviews share one manual Squeegee batch; different stats stay separate",()=>{
 const p=planBatches(snapshot,schedules,{now});
 assert.equal(p.recipients,3);assert.equal(p.batches.length,2);
 assert.equal(p.readyForCompleteReviews,true);
 assert.deepEqual(p.batches[0].refs,["CUS1","CUS2"]);
 assert.deepEqual(p.batches[1].refs,["CUS3"]);
 const html=mergeTemplate("<html>"+MARKER+"</html>",p.batches[0].card);
 assert.match(html,/PERFECT CURRENT STREAK/);assert.match(html,/4 cleans/);
 assert.doesNotMatch(html,/CUS1|CUS2|example.invalid/);
});
test("unknown schedules are not treated as no active bins; duplicate email held",()=>{
 const s=structuredClone(snapshot);s.accounts[1].email=s.accounts[0].email;
 const p=planBatches(s,null,{now});
 assert.equal(p.recipients,1);assert.equal(p.held.length,2);
 assert.equal(p.unknownSchedules,1);assert.equal(p.readyForCompleteReviews,false);
 assert.equal(p.batches[0].card.activeBins,null);
});
test("schedule date and duplicate job evidence must be valid; template marker exactly once",()=>{
 assert.throws(()=>parseSchedules({...schedules,asOf:"2026-12-04"},snapshot),/mismatch/);
 const s=structuredClone(schedules);s.accounts[1].jobs[0].jobId=s.accounts[0].jobs[0].jobId;
 assert.throws(()=>parseSchedules(s,snapshot),/invalid_active/);
 const card=planBatches(snapshot,schedules,{now}).batches[0].card;
 assert.throws(()=>mergeTemplate("<html></html>",card),/marker/);
 assert.throws(()=>mergeTemplate(MARKER+MARKER,card),/marker/);
});