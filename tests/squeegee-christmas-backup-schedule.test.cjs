const test=require("node:test");
const assert=require("node:assert/strict");
const {buildYearReview}=require("../netlify/functions/lib/christmasYearReview.js");
const uuid=i=>"12345678-1234-4234-8234-"+String(i).padStart(12,"0");
test("extract four-weekly job dictionary and quantities as found in the December Squeegee backup",async()=>{
 const {makeScheduleState,acceptScheduleRecord,finishScheduleImport}=await import("../public/christmas-sqg-schedule.mjs");
 const state=makeScheduleState(),customerId=uuid(1);
 function job(i,extra){return {_id:uuid(i),customerId,frequencyType:2,frequencyInterval:4,services:[{description:"Brown",quantity:1}],...extra};}
 const jobs=[job(2,{}),job(3,{frequencyType:0}),job(4,{state:"inactive"}),job(5,{_deleted:true}),job(6,{frequencyInterval:8}),job(7,{services:[{description:"Black",quantity:2},{description:"Blue"},{description:"Glass Caddy"}]}),job(8,{services:[{description:"Glass Caddy"}]}),job(9,{isQuote:true})];
 acceptScheduleRecord(state,{resourceType:"customers",_id:customerId,state:"active",jobs:Object.fromEntries(jobs.map(j=>[j._id,j]))});
 acceptScheduleRecord(state,{resourceType:"customers",_id:uuid(10),state:"inactive",jobs:{}});
 const result=finishScheduleImport(state,"2026-12-05");
 assert.equal(result.accounts.length,1);
 assert.deepEqual(result.accounts[0].jobs.map(j=>[j.label,j.quantity]),[["Brown",1],["Black + Blue",3]]);
 assert.equal(result.accounts[0].complete,true);
 assert.throws(()=>acceptScheduleRecord(state,{resourceType:"customers",_id:customerId,state:"active",jobs:{}}),/duplicate/);
});
test("current subscriptions are not dropped because the historical job colour set changed",()=>{
 const asOf="2026-12-05",now=Date.parse(asOf+"T12:00:00Z");
 const customerId=uuid(1),jobId=uuid(2);
 const account={id:customerId,jobs:[{id:jobId,label:"Brown + Blue",currentStreak:4}],
 events:["2026-09-12","2026-10-10","2026-11-07",asOf].map(date=>({j:0,date,event:"paid_completed_clean",quantity:2}))};
 const s={customerId,jobId,label:"Brown",quantity:1,active:true,intervalDays:28};
 const r=buildYearReview(account,[s],{asOf,now});
 assert.equal(r.activeBins,1);assert.equal(r.rows[0].streak,null);assert.equal(r.perfect,false);
 const grouped=buildYearReview(account,[{...s,label:"Blue + Brown",quantity:2}],{asOf,now});
 assert.equal(grouped.rows[0].streak,4);assert.equal(grouped.rows[0].shared,true);assert.equal(grouped.perfect,false);
});
