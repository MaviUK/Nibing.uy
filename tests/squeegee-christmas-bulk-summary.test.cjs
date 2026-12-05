const test=require("node:test");
const assert=require("node:assert/strict");
const {prepareCampaign,lookupSummary,summary,EXPIRES,publishCampaign,revokeCampaign}=require("../netlify/functions/lib/christmasBulkSummary.js");
const {renderBulkCampaignEmail}=require("../netlify/functions/lib/christmasCampaignEmail.js");
const {renderYearReview}=require("../netlify/functions/lib/christmasYearReviewPng.js");
const asOf="2026-12-05",now=Date.parse(asOf+"T12:00:00Z"),key="a".repeat(64);
const id=i=>"12345678-1234-4234-8234-"+String(i).padStart(12,"0");
function account(i,n){
 return {id:id(i),ref:"CUS"+i,firstName:"Example",town:"Bangor",email:"example"+i+"@example.invalid",jobs:[{id:id(i+100),label:"Black",currentStreak:n}],events:[...["2026-09-12","2026-10-10","2026-11-07","2026-12-05"].slice(-n).map(date=>({date,j:0,event:"paid_completed_clean",quantity:1})),{date:"2026-08-15",j:0,event:"recorded_skip"}]};
}
const accounts=[account(1,4),account(2,2),account(3,3)];
const snapshot={version:1,asOf,accounts};
const schedules={version:1,asOf,accounts:accounts.map(a=>({customerId:a.id,complete:true,jobs:[{jobId:a.jobs[0].id,label:"Black",active:true,intervalDays:28,quantity:1}]}))};
const ledger={sourceAsOf:asOf,records:accounts.map((a,i)=>({ref:a.ref,alias:a.id,firstName:a.firstName,town:a.town,consent:i===2?"withdrawn":"granted"}))};
const inputs={snapshot,schedules,ledger,eligible:{aliases:new Set(accounts.map(a=>a.id))},canonicalRef:x=>x,accessKey:key,now};
test("one campaign resolves different verified customers without storing individual visits or identities",()=>{
 const record=prepareCampaign(inputs);
 assert.equal(record.count,2);
 const get=ref=>lookupSummary(record,{key,ref,ledger,now});
 assert.equal(get("CUS1").cleans,4);
 assert.equal(get("CUS2").cleans,2);
 assert.equal(get("CUS1").skips,1);
 assert.equal(get("CUS1").activeBins,1);
 assert.equal(get("CUS1").rows[0].streak,4);
 assert.equal(get("CUS3"),null);
 const stored=JSON.stringify(record);
 assert.doesNotMatch(stored,/skipVisits|skipBreakdown|2026-08-15|example.invalid|Example|Bangor|CUS1|jobId/);
});
test("unknown keys and refs, withdrawn consent and expired campaigns show no summary",()=>{
 const record=prepareCampaign(inputs);
 assert.equal(lookupSummary(record,{key:"b".repeat(64),ref:"CUS1",ledger,now}),null);
 assert.equal(lookupSummary(record,{key,ref:"CUS999",ledger,now}),null);
 assert.equal(lookupSummary(record,{key,ref:"CUS1",ledger,now:EXPIRES}),null);
 const changed=structuredClone(ledger);changed.records[0].consent="withdrawn";
 assert.equal(lookupSummary(record,{key,ref:"CUS1",ledger:changed,now}),null);
});
test("missing or mismatched schedule and duplicate refs fail closed",()=>{
 assert.throws(()=>prepareCampaign({...inputs,schedules:null}),/source_unverified/);
 assert.throws(()=>prepareCampaign({...inputs,ledger:{...ledger,sourceAsOf:"2026-12-04"}}),/source_unverified/);
 const duplicate=structuredClone(snapshot);duplicate.accounts[1].ref="CUS1";
 assert.throws(()=>prepareCampaign({...inputs,snapshot:duplicate}),/no_eligible/);
});
test("bulk template contains reference token and hosted original image, not sample numbers",()=>{
 const html=renderBulkCampaignEmail(key);
 assert.match(html,/christmas-email-review\?campaign=a{64}&amp;ref=\[customerRef\]/);
 assert.match(html,/https:\/\/nibing\.uy\/ni-bin-guy-christmas-2026-scene-hd\.png/);
 assert.doesNotMatch(html,/DESIGN PREVIEW|EXAMPLE FIGURES|NI_BIN_GUY_YEAR_REVIEW|raw\.githubusercontent/);
 assert.throws(()=>renderBulkCampaignEmail("bad"),/campaign_key_required/);
});
test("summary PNG ignores private skip dates even when passed a private card accidentally",()=>{
 const record=prepareCampaign(inputs),card=lookupSummary(record,{key,ref:"CUS1",ledger,now});
 const withDates={...card,skipVisits:[{label:"Black bin",date:"2026-08-15"}],skipBreakdown:{secret:"private"}};
 const a=renderYearReview(card,{summaryOnly:true}),b=renderYearReview(withDates,{summaryOnly:true});
 assert.deepEqual(a,b);
 assert.equal(a.readUInt32BE(16),1080);
 assert.equal(a[25],2); // opaque RGB PNG
 assert.equal(renderYearReview(null,{summaryOnly:true}).readUInt32BE(20),164);
});

test("an existing campaign cannot be overwritten; explicit revocation enables a replacement",async()=>{
 let value=null;
 const store={get:async()=>value,setJSON:async(k,v,o)=>{
  if(o?.onlyIfNew&&value)return {modified:false};
  value=v;return {modified:true};
 },delete:async()=>{value=null;}};
 await publishCampaign(store,inputs);
 await assert.rejects(()=>publishCampaign(store,{...inputs,accessKey:"b".repeat(64)}),/revoke_existing/);
 await revokeCampaign(store);
 const second=await publishCampaign(store,{...inputs,accessKey:"b".repeat(64)});
 assert.equal(second.key,"b".repeat(64));
});
