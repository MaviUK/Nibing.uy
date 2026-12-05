const test=require("node:test");
const assert=require("node:assert/strict");
const {buildChristmasAward,renderChristmasAward}=require("../netlify/functions/lib/christmasStreakAwards.js");
const now=Date.parse("2026-12-05T12:00:00Z"),asOf="2026-12-05";
const dates=["2026-09-12","2026-10-10","2026-11-07","2026-12-05"];
const completed=(j,date)=>({j,date,event:"paid_completed_clean"});
const active=(jobId,extra={})=>({customerId:"customer-a",jobId,active:true,intervalDays:28,...extra});
function fixture(){
 const account={id:"customer-a",jobs:[
  {id:"black-a",label:"Black",currentStreak:4},
  {id:"black-b",label:"Black",currentStreak:4},
  {id:"blue-a",label:"Blue",currentStreak:3},
  {id:"brown-oneoff",label:"Brown",currentStreak:4},
  {id:"green-inactive",label:"Green",currentStreak:4}
 ],events:dates.flatMap(date=>[0,1,3,4].map(j=>completed(j,date)))
   .concat(dates.slice(1).map(date=>completed(2,date)))};
 const subscriptions=[active("black-a"),active("black-b"),active("blue-a"),
  active("brown-oneoff",{intervalDays:0}),
  active("green-inactive",{active:false}),
  active("unknown",{customerId:"other-customer"})];
 return {account,subscriptions};
}
test("qualify four or more visits per active four-weekly job; preserve duplicate colours",()=>{
 const {account,subscriptions}=fixture();
 const award=buildChristmasAward(account,subscriptions,{now,asOf});
 assert.equal(award.ready,true);
 assert.equal(award.subscribedBins,3);
 assert.deepEqual(award.qualifying.map(x=>[x.display,x.streak]),
  [["Black bin 1",4],["Black bin 2",4]]);
 assert.equal(award.perfect,false);
 const html=renderChristmasAward(award);
 assert.match(html,/Black bin 1/);
 assert.match(html,/Black bin 2/);
 assert.doesNotMatch(html,/Brown bin|Green bin|Blue bin|PERFECT STREAK|customer-a/);
});
test("perfect streak requires every verified active job to qualify",()=>{
 const {account,subscriptions}=fixture();
 account.jobs[2].currentStreak=4;
 account.events.push(completed(2,dates[0]));
 const award=buildChristmasAward(account,subscriptions,{now,asOf});
 assert.equal(award.qualifying.length,3);
 assert.equal(award.perfect,true);
 assert.match(renderChristmasAward(award),/PERFECT STREAK/);
});
test("missed visits reset only that job; expired runs do not qualify",()=>{
 const {account,subscriptions}=fixture();
 account.events.push({j:0,date:"2026-11-08",event:"recorded_skip"});
 let award=buildChristmasAward(account,subscriptions,{now,asOf});
 assert.deepEqual(award.qualifying.map(x=>x.display),["Black bin 2"]);
 account.events=account.events.map(e=>({...e,date:e.date==="2026-12-05"?"2026-10-10":e.date}));
 award=buildChristmasAward(account,subscriptions,{now,asOf});
 assert.equal(award.qualifying.length,0);
 assert.equal(renderChristmasAward(award),"");
});
test("stale data, unidentified subscriptions and duplicate jobs cannot create misleading email awards",()=>{
 const {account,subscriptions}=fixture();
 assert.equal(buildChristmasAward(account,subscriptions,{now,asOf:"2026-11-27"}).ready,false);
 assert.equal(buildChristmasAward(account,[],{now,asOf}).qualifying.length,0);
 assert.equal(renderChristmasAward(buildChristmasAward(account,[...subscriptions,active("missing")],{now,asOf})),"");
 assert.equal(buildChristmasAward(account,[...subscriptions,active("black-a")],{now,asOf}).ready,false);
});
test("grouped legacy records are labelled as shared, not independent perfect streaks",()=>{
 const {account}=fixture();
 account.jobs[0].label="Black + Brown";
 const award=buildChristmasAward(account,[active("black-a")],{now,asOf});
 assert.equal(award.qualifying[0].display,"Black + Brown bins (shared job)");
 assert.equal(award.perfect,false);
});