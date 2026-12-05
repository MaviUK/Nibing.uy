const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const root=path.join(__dirname,"..");
const source=p=>fs.readFileSync(path.join(root,p),"utf8");
function fixture(){
 const asOf="2026-12-05",id="12345678-1234-4234-8234-000000000001";
 return {snapshot:{version:1,asOf,scoringVersion:"2026-11-streak-20-plus-1-per-job-per-paid-bin-v3",
  penaltySourceVersion:"2026-11-flat-overdue-1xp-per-job-day-v3",accounts:[{id,jobs:[]}]},
  schedule:{version:1,asOf,accounts:[{customerId:id,complete:true,jobs:[],skipDetails:[]}]},
  summary:{verifiedPaidBins:27097}};
}
async function runBrowser({result=fixture(),revision="history-revision",scheduleOk=true}={}){
 const listeners={},requests=[],writes=[],messages=[],posts=[];
 const form={action:"/leaderboard-admin/upload",addEventListener:(name,fn)=>listeners[name]=fn,
  querySelector:()=>({value:"test-owner-csrf"})};
 const input={files:[{name:"backup.sqg",size:20000}],addEventListener(){},disabled:false};
 const error={setAttribute(){},focus(){},set textContent(value){messages.push(value);}};
 const progress={style:{},value:0};
 const button={disabled:true};
 class Worker{
  postMessage(value){posts.push(value);this.onmessage({data:{type:"complete",result}});}
  terminate(){}
 }
 class FormData{
  constructor(){this.fields=new Map();}
  append(key,value){this.fields.set(key,value);}
  get(key){return this.fields.get(key);}
 }
 const doc={getElementById:id=>({"hq-history-upload-form":form,"hq-history-file":input,
  "hq-upload-error":error,"hq-upload-progress":progress,"hq-import-button":button})[id],
  open(){},write(s){writes.push(s);},close(){}};
 const response=(ok,text,rev=null)=>({ok,status:ok?200:409,text:async()=>text,
  headers:{get:key=>key==="X-Year-Review-History-Revision"?rev:null}});
 const fetch=async(url,opts)=>{
  requests.push({url,...opts});
  if(opts.method!=="POST")return {ok:true,json:async()=>({records:[]})};
  if(opts.body.get("action")==="save_review_schedule")
   return response(scheduleOk,"Year in Review status");
  return response(true,"History updated",revision);
 };
 vm.runInNewContext(source("public/leaderboard-admin-sqg-import-20261128.mjs"),{document:doc,Worker,FormData,Blob,fetch});
 await listeners.submit({preventDefault(){}});
 return {requests,writes,messages,posts};
}
test("one selected backup supplies the history and matching review schedule automatically",async()=>{
 const r=await runBrowser();
 assert.equal(r.posts.length,1);
 assert.equal(r.posts[0].file.name,"backup.sqg");
 const uploads=r.requests.filter(x=>x.method==="POST");
 assert.equal(uploads.length,2);
 assert.equal(uploads[0].body.get("history") instanceof Blob,true);
 assert.equal(uploads[1].body.get("schedule") instanceof Blob,true);
 assert.equal(uploads[1].body.get("historyRevision"),"history-revision");
 assert.equal(uploads[1].body.get("action"),"save_review_schedule");
 assert.equal(uploads[1].body.get("csrf"),"test-owner-csrf");
 assert.deepEqual(r.writes,["Year in Review status"]);
});
test("missing schedule prevents import before history is changed",async()=>{
 const f=fixture();delete f.schedule;
 const r=await runBrowser({result:f});
 assert.equal(r.requests.filter(x=>x.method==="POST").length,0);
 assert.match(r.messages.at(-1),/not extracted/);
});
test("a failed follow-up save never reports that both updates succeeded",async()=>{
 const r=await runBrowser({scheduleOk:false});
 assert.equal(r.writes.length,0);
 assert.match(r.messages.at(-1),/Cleaning history was accepted, but Year in Review was not confirmed/);
 const missing=await runBrowser({revision:null});
 assert.equal(missing.requests.filter(x=>x.method==="POST").length,1);
 assert.match(missing.messages.at(-1),/did not confirm its revision/);
});
test("the normal worker extracts both summaries and server binds schedule to authenticated import revision",()=>{
 const worker=source("public/leaderboard-admin-sqg-worker-20261128.mjs");
 const handler=source("netlify/functions/leaderboardAdminUpload.mjs");
 assert.match(worker,/outcome\.schedule=finishScheduleImport\(scheduleState,asOf\)/);
 assert.match(worker,/if\(scheduleState\)acceptScheduleRecord\(scheduleState,row\)/);
 assert.ok(handler.indexOf("uploadCsrf.isAllowedOwnerUpload")<handler.indexOf('form.get("action")==="save_review_schedule"'));
 assert.match(handler,/current\.etag!==revision/);
 assert.match(handler,/scheduleCache\.saveSchedule\(privateStore/);
 assert.match(handler,/scheduleCache\.loadSchedule\(privateStore/);
 assert.match(handler,/previousRecord\?\.etag\?\{"X-Year-Review-History-Revision":previousRecord\.etag\}/);
 assert.match(handler,/saved\?\.etag\?\{"X-Year-Review-History-Revision":saved\.etag\}/);
});
