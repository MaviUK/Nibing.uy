const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const {renderYearReview}=require("../netlify/functions/lib/christmasYearReviewPng.js");
const {renderBulkCampaignEmail,renderPrivateCampaignEmail}=require("../netlify/functions/lib/christmasCampaignEmail.js");
const card={version:1,asOf:"2026-12-05",cleans:24,skips:1,best:12,activeBins:2,activeJobs:2,rows:[{label:"Brown",display:"Brown bin",quantity:1,streak:12},{label:"Black",display:"Black bin",quantity:1,streak:12}],perfect:true,badge:"PERFECT CURRENT STREAK",skipVisits:[{label:"Brown bin",date:"2026-01-12"}]};
test("private compact image includes missed visit details below the original grid",()=>{
 const detailed=renderYearReview(card,{detailedGrid:true});
 const limited=renderYearReview(card,{summaryOnly:true});
 assert.equal(detailed.readUInt32BE(16),1080);
 assert.equal(detailed.readUInt32BE(20),limited.readUInt32BE(20)+111);
 assert.notDeepEqual(detailed,renderYearReview({...card,skipVisits:[{label:"Black bin",date:"2026-02-09"}]},{detailedGrid:true}));
 assert.deepEqual(limited,renderYearReview({...card,skipVisits:[{label:"Black bin",date:"2026-02-09"}]},{summaryOnly:true,detailedGrid:true}));
});
test("bulk template contains no click-through button; only recipient-specific template includes private token",()=>{
 const key="a".repeat(64),token="b".repeat(64);
 const bulk=renderBulkCampaignEmail(key),individual=renderPrivateCampaignEmail(token);
 assert.doesNotMatch(bulk,/customer-hq#christmas-review|VIEW MISSED BIN DATES/);
 assert.match(bulk,/christmas-email-review\?campaign=a{64}&amp;ref=\[customerRef\]/);
 assert.doesNotMatch(bulk,/christmas-year-review\?token=/);
 assert.match(individual,/christmas-year-review\?token=b{64}/);
 assert.doesNotMatch(individual,/christmas-email-review\?campaign=/);
 assert.throws(()=>renderPrivateCampaignEmail("[customerRef]"),/private_review_token_required/);
});
test("Customer HQ detailed review is gated by the existing verified session",()=>{
 const source=fs.readFileSync(path.join(root,"netlify/functions/customerHQ.mjs"),"utf8");
 const start=source.indexOf('      if(view==="christmas-review"){');
 const end=source.indexOf('      if(!session)return respond(200',start);
 assert.ok(start>=0&&end>start);
 const block=source.slice(start,end);
 assert.match(block,/if\(!session\)return respond\(401/);
 assert.match(block,/buildYearReview\(session\.account/);
 assert.match(block,/revision:savedHistory\?\.etag/);
 assert.doesNotMatch(block,/searchParams\.get\("ref"\)/);
 assert.match(block,/detailedGrid:true/);
});
