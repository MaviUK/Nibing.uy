const test=require("node:test");
const assert=require("node:assert/strict");
const {saveSchedule,loadSchedule,KEY,EXPIRY}=require("../netlify/functions/lib/christmasYearReviewScheduleStore.js");
const {planBatches}=require("../netlify/functions/lib/christmasYearReviewBatches.js");
const uuid=i=>"12345678-1234-4234-8234-"+String(i).padStart(12,"0");
const asOf="2026-12-05",now=Date.parse(asOf+"T12:00:00Z"),id=uuid(1),jobId=uuid(2);
const snapshot={version:1,asOf,accounts:[{id,ref:"CUS1",email:"fixture@example.invalid",
 jobs:[{id:jobId,label:"Brown",currentStreak:4}],
 events:["2026-09-12","2026-10-10","2026-11-07",asOf].map(date=>({j:0,date,event:"paid_completed_clean",quantity:1}))}]};
const schedule={version:1,asOf,accounts:[{customerId:id,complete:true,privateNote:"never retain",
 jobs:[{jobId,label:"Brown",quantity:1,active:true,intervalDays:28,privateNote:"never retain"}]}]};
const args={snapshot,revision:"verified-revision-1",now};
function store(){const data=new Map();return {data,async setJSON(k,v){data.set(k,structuredClone(v));},async get(k){return data.get(k);}};}
test("subsequent preview without uploading again restores the active bins and current streak",async()=>{
 const s=store();
 assert.equal(await loadSchedule(s,args),null);
 assert.equal(planBatches(snapshot,null,{now}).batches[0].card.activeBins,null);
 await saveSchedule(s,{...args,schedule});
 const restored=await loadSchedule(s,args);
 const card=planBatches(snapshot,restored,{now}).batches[0].card;
 assert.equal(card.activeBins,1);assert.equal(card.rows[0].streak,4);
 assert.equal(card.badge,"PERFECT CURRENT STREAK");
 assert.doesNotMatch(JSON.stringify(s.data.get(KEY)),/never retain|fixture@example.invalid|CUS1/);
});
test("new history revision, mismatched date, expiration and incomplete schedules fail closed",async()=>{
 const s=store();await saveSchedule(s,{...args,schedule});
 assert.equal(await loadSchedule(s,{...args,revision:"new-revision"}),null);
 assert.equal(await loadSchedule(s,{...args,snapshot:{...snapshot,asOf:"2026-12-06"}}),null);
 assert.equal(await loadSchedule(s,{...args,now:EXPIRY}),null);
 await assert.rejects(saveSchedule(s,{...args,schedule:{...schedule,accounts:[]}}),/incomplete_schedule/);
 assert.ok(await loadSchedule(s,args));
});
