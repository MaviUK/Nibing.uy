const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {renderCampaignEmail,renderBulkCampaignEmail}=require("../netlify/functions/lib/christmasCampaignEmail.js");
const card={version:1,asOf:"2026-12-05",cleans:24,skips:1,best:12,activeBins:2,activeJobs:2,rows:[{label:"Brown",display:"Brown bin",quantity:1,streak:12},{label:"Black",display:"Black bin",quantity:1,streak:12}],perfect:true,badge:"PERFECT CURRENT STREAK",skipVisits:[{label:"Brown bin",date:"2026-03-16"}]};
test("direct detailed Squeegee HTML includes the bin and date, not a click-through button",()=>{
 const html=renderCampaignEmail(card);
 assert.match(html,/Brown bin &mdash; 16 Mar 2026/);
 assert.doesNotMatch(html,/VIEW MISSED BIN DATES|christmas-email-review\?campaign=/);
 assert.match(html,/\[firstname\]/);
 assert.doesNotMatch(renderBulkCampaignEmail("a".repeat(64)),/VIEW MISSED BIN DATES/);
});
test("owner page separates full review from shared summary and shows matching recipients",()=>{
 const src=fs.readFileSync(path.join(__dirname,"../netlify/functions/leaderboardChristmasReviewBatches.mjs"),"utf8");
 assert.match(src,/GENERATE FULL EMAIL WITH MISSED BIN DATES/);
 assert.match(src,/ONE BULK EMAIL FOR ALL CUSTOMERS/);
 assert.match(src,/Matching customer references/);
 assert.match(src,/scheduleStatus\+bulkForm\(token,activeBulk\)/);
 assert.match(src,/Advanced: private individual reviews and schedule repair/);
});
