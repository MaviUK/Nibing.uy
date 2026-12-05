const test=require("node:test");
const assert=require("node:assert/strict");
const {buildYearReview}=require("../netlify/functions/lib/christmasYearReview.js");
const {renderYearReview}=require("../netlify/functions/lib/christmasYearReviewPng.js");
const {prepareReview,readReview,serveReview,EXPIRES}=require("../netlify/functions/lib/christmasYearReviewTokens.js");
const now=Date.parse("2026-12-05T12:00:00Z"),asOf="2026-12-05";
const dates=["2026-09-12","2026-10-10","2026-11-07","2026-12-05"];
const complete=(j,date,quantity=1,event="paid_completed_clean")=>({j,date,quantity,event});
const skip=(j,date)=>({j,date,event:"recorded_skip",quantity:0});
const job=(id,label,currentStreak)=>({id,label,currentStreak});
const sub=(jobId,label,extra={})=>({customerId:"private-account",jobId,label,quantity:1,active:true,intervalDays:28,...extra});
function fixture(){
 return {account:{id:"private-account",ref:"CUS99999",email:"sample@example.invalid",
 jobs:[job("a","Black",4),job("b","Black",4),job("c","Blue",1),job("d","Brown",1),job("e","Other job",0)],
 events:[...dates.map(d=>complete(0,d)),...dates.map(d=>complete(1,d,1,"completed_payment_not_verified")),
 complete(2,"2026-10-10"),skip(2,"2026-11-07"),complete(2,"2026-12-05"),
 complete(3,"2026-09-12",2),complete(4,"2026-12-05",0,"completed_non_bin_service"),
 complete(0,"2025-12-20")]},
 subscriptions:[sub("a","Black"),sub("b","Black"),sub("c","Blue"),
 sub("d","Brown",{active:false}),sub("z","Green",{intervalDays:0})],asOf,now};
}
test("review counts physical bin cleans irrespective of payment, annual dates and distinct skipped visits",()=>{
 const f=fixture(),r=buildYearReview(f.account,f.subscriptions,f);
 assert.equal(r.cleans,12);assert.equal(r.skips,1);assert.equal(r.best,4);
 assert.equal(r.activeBins,3);assert.equal(r.activeJobs,3);
 assert.deepEqual(r.rows.map(x=>[x.display,x.streak]),[["Black bin 1",4],["Black bin 2",4],["Blue bin",1]]);
 assert.equal(r.perfect,false);assert.equal(r.badge,"STREAK STARTER");
});
test("unverified schedule does not turn historical jobs into active subscriptions",()=>{
 const f=fixture(),r=buildYearReview(f.account,null,f);
 assert.equal(r.cleans,12);assert.equal(r.activeJobs,null);
 assert.equal(r.activeBins,null);assert.deepEqual(r.rows,[]);assert.equal(r.perfect,false);
});
test("all active single-bin jobs need a four-clean run for the perfect award",()=>{
 const f=fixture();f.subscriptions=f.subscriptions.filter(s=>s.jobId!=="c");
 assert.equal(buildYearReview(f.account,f.subscriptions,f).perfect,true);
 f.subscriptions.push(sub("new","Green"));
 const r=buildYearReview(f.account,f.subscriptions,f);
 assert.equal(r.rows.at(-1).streak,null);assert.equal(r.perfect,false);
 f.subscriptions=f.subscriptions.filter(s=>s.jobId!=="new");
 f.subscriptions[0].quantity=2;
 assert.equal(buildYearReview(f.account,f.subscriptions,f).perfect,false);
});
test("annual best is reset on a gap, a recorded skip or a calendar year boundary",()=>{
 const f=fixture();f.account.jobs=[job("a","Black",5)];
 f.account.events=[complete(0,"2025-12-13"),complete(0,"2026-01-10"),
 complete(0,"2026-02-07"),complete(0,"2026-06-06"),skip(0,"2026-06-06"),
 complete(0,"2026-07-04"),complete(0,"2026-08-01")];
 f.subscriptions=[sub("a","Black")];
 const r=buildYearReview(f.account,f.subscriptions,f);
 assert.equal(r.best,2);assert.equal(r.rows[0].streak,0);
});
test("stale imports or future-dated events cannot create a card",()=>{
 const f=fixture();
 assert.equal(buildYearReview(f.account,f.subscriptions,{...f,asOf:"2026-11-01"}),null);
 f.account.events.push(complete(0,"2026-12-20"));
 assert.equal(buildYearReview(f.account,f.subscriptions,f),null);
});
test("private PNG review tokens are isolated, expiring and never store identity",async()=>{
 const f=fixture(),data=new Map();
 const store={async setJSON(k,v){data.set(k,structuredClone(v));},async get(k){return data.get(k);}};
 const {token,card}=await prepareReview({...f,store});
 assert.match(token,/^[a-f0-9]{64}$/);
 assert.doesNotMatch(JSON.stringify([...data]),/private-account|CUS99999|sample@example.invalid/);
 assert.deepEqual(await readReview({token,store,now}),card);
 assert.equal(await readReview({token:"CUS99999",store,now}),null);
 assert.equal(await readReview({token,store,now:EXPIRES}),null);
 const res=await serveReview({method:"GET",token,store,now});
 assert.equal(res.headers["Content-Type"],"image/png");
 assert.match(res.headers["Cache-Control"],/no-store/);
 assert.equal(Buffer.from(res.body,"base64").subarray(0,8).toString("hex"),"89504e470d0a1a0a");
 const fallback=await serveReview({method:"GET",token:"0".repeat(64),store,now});
 assert.notEqual(res.body,fallback.body);
 assert.equal(renderYearReview(card).readUInt32BE(16),1080);
});
