const test=require("node:test");
const assert=require("node:assert/strict");
const {renderCampaignEmail,renderBulkCampaignEmail,renderPrivateCampaignEmail}=require("../netlify/functions/lib/christmasCampaignEmail.js");
const card={version:1,asOf:"2026-12-05",cleans:37,skips:1,best:13,activeBins:2,activeJobs:2,rows:[{label:"Black",display:"Black",quantity:1,streak:13},{label:"Brown",display:"Brown",quantity:1,streak:8}],perfect:false,badge:"CLEAN MACHINE",skipVisits:[{label:"Brown bin",date:"2026-03-16"}]};
test("complete Christmas email includes real review values and original artwork, not sample data or private image URL",()=>{
 const html=renderCampaignEmail(card);
 assert.match(html,/>37<\/div>/);
 assert.match(html,/Brown bin &mdash; 16 Mar 2026/);
 assert.match(html,/13 cleans/);
 assert.match(html,/8 cleans/);
 assert.match(html,/https:\/\/nibing\.uy\/ni-bin-guy-christmas-2026-scene-hd\.png/);
 assert.match(html,/\[firstname\]/);
 assert.match(html,/\[customerRef\]/);
 assert.doesNotMatch(html,/DESIGN PREVIEW|EXAMPLE FIGURES|NI_BIN_GUY_YEAR_REVIEW|raw\.githubusercontent\.com|christmas-year-review\?token=/i);
 assert.equal((html.match(/YOUR 2026 YEAR IN REVIEW/g)||[]).length,1);
 assert.ok(Buffer.byteLength(html)<95000);
});
test("unverified schedules and invalid review data are not emitted as complete emails",()=>{
 assert.throws(()=>renderCampaignEmail({...card,activeBins:null}),/verified_review/);
 assert.throws(()=>renderCampaignEmail({...card,cleans:-1}),/verified_review/);
 assert.throws(()=>renderCampaignEmail(null),/verified_review/);
});

test("Christmas emails include one Google review button with the same public link for everyone",()=>{
 const emails=[renderCampaignEmail(card),renderBulkCampaignEmail("a".repeat(64)),renderPrivateCampaignEmail("b".repeat(64))];
 for(const html of emails){
  const buttons=html.match(/<a\b[^>]*>LEAVE A GOOGLE REVIEW<\/a>/g)||[];
  assert.equal(buttons.length,1);
  assert.ok(buttons[0].includes('href="https://g.page/r/CTWBGZGOixmiEBE/review"'));
 }
});
