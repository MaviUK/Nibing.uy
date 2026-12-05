const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
test("Owner customer and achievement navigation includes a visible Year in Review link",()=>{
 const source=fs.readFileSync(path.join(__dirname,"../netlify/functions/leaderboardAdmin.mjs"),"utf8");
 assert.match(source,/<a class="year-review" href="\/leaderboard-admin\/christmas-review\/batches">/);
 assert.match(source,/2026 YEAR IN REVIEW/);
 assert.match(source,/\.admin-nav a\.year-review\{grid-column:1\/-1/);
 assert.match(source,/owner\.validCookie\(cookie,process\.env,Date\.now\(\),scope\)/);
});