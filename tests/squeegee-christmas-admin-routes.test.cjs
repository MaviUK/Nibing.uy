const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");

test("Christmas owner pages have literal deploy-discoverable Netlify routes",()=>{
 for(const [file,route] of [
  ["leaderboardChristmasReview","/leaderboard-admin/christmas-review"],
  ["leaderboardChristmasReviewBatches","/leaderboard-admin/christmas-review/batches"]
 ]){
  const source=fs.readFileSync(path.join(__dirname,"../netlify/functions",file+".mjs"),"utf8");
  const config=source.slice(source.lastIndexOf("export const config="));
  assert.ok(config.includes('path:"'+route+'"'),file+" must register a literal path");
  assert.ok(!config.includes("path:PATH"),"a variable path is not discovered");
  assert.match(source,/owner\.validCookie\(cookie,process\.env,Date\.now\(\),scope\)/);
 }
});
