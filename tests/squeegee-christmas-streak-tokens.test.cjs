const test=require("node:test");
const assert=require("node:assert/strict");
const {prepareAwardToken,readAwardToken,serveAward,EXPIRES}=require("../netlify/functions/lib/christmasStreakTokens.js");
const now=Date.parse("2026-12-05T12:00:00Z"),asOf="2026-12-05";
function store(){
 const values=new Map();
 return {values,async setJSON(key,value){values.set(key,structuredClone(value));},
  async get(key){return values.get(key);}};
}
function fixture(label="Black"){
 const account={id:"customer-private-id",email:"private@example.invalid",ref:"CUS12345678",
   jobs:[{id:"job-a",label,currentStreak:4}],
   events:["2026-09-12","2026-10-10","2026-11-07","2026-12-05"].map(date=>({date,j:0,event:"paid_completed_clean"}))};
 return {account,subscriptions:[{customerId:account.id,jobId:"job-a",active:true,intervalDays:28}],asOf,now};
}
test("opaque tokens resolve only their award, not customer identities",async()=>{
 const s=store();
 const token=await prepareAwardToken({...fixture(),store:s});
 const other=await prepareAwardToken({...fixture("Blue"),store:s});
 assert.match(token,/^[a-f0-9]{64}$/);
 assert.notEqual(token,other);
 const saved=JSON.stringify([...s.values]);
 assert.doesNotMatch(saved,/customer-private-id|private@example.invalid|CUS12345678|job-a/);
 assert.ok(!saved.includes(token));
 assert.equal((await readAwardToken({token,store:s,now})).rows[0].label,"Black");
 assert.equal((await readAwardToken({token:other,store:s,now})).rows[0].label,"Blue");
 const fallback={rows:[],perfect:false};
 for(const invalid of ["CUS12345678","[christmasCardToken]","0".repeat(64),"",null]){
   assert.deepEqual(await readAwardToken({token:invalid,store:s,now}),fallback);
 }
 assert.deepEqual(await readAwardToken({token,store:s,now:EXPIRES}),fallback);
});
test("sendable PNGs, no caching, neutral fallback for unknown tokens",async()=>{
 const s=store(),token=await prepareAwardToken({...fixture(),store:s});
 const a=await serveAward({method:"GET",token,store:s,now});
 const b=await serveAward({method:"GET",token:"0".repeat(64),store:s,now});
 assert.equal(a.statusCode,200);assert.equal(a.headers["Content-Type"],"image/png");
 assert.match(a.headers["Cache-Control"],/no-store/);
 assert.equal(Buffer.from(a.body,"base64").subarray(0,8).toString("hex"),"89504e470d0a1a0a");
 assert.equal(Buffer.from(b.body,"base64").subarray(0,8).toString("hex"),"89504e470d0a1a0a");
 assert.notEqual(a.body,b.body);
 assert.equal((await serveAward({method:"POST",token,store:s,now})).statusCode,405);
});
test("stale or unverified subscriptions are rejected before token issuance",async()=>{
 const s=store();
 await assert.rejects(prepareAwardToken({...fixture(),asOf:"2026-11-01",store:s}),/unverified/);
 assert.equal(s.values.size,0);
});