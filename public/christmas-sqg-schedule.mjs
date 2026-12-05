// Browser-only extraction of active four-weekly jobs from the original
// Squeegee .sqg archive. Confirmed against the 5 December 2026 export:
// customer.jobs is an object keyed by the job UUID; frequencyType 2 with
// frequencyInterval 4 is a four-weekly job. Inactive jobs remain in the
// object. The output includes only private IDs and bin/service summaries.
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const COLOURS=["Black","Brown","Blue","Green"];
const OTHER=/SURCHARGE|SPEACIAL PRICE|SPECIAL PRICE|GLASS|CADDY|FECES|FAECES/i;
function validDay(value){
 return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
  Number.isFinite(Date.parse(value+"T12:00:00Z"))&&
  new Date(value+"T12:00:00Z").toISOString().slice(0,10)===value;
}
function binServices(services){
 if(!Array.isArray(services))throw Error("missing_current_job_services");
 const names=new Set();let quantity=0;
 for(const service of services){
  const text=String(service?.description||"");
  if(OTHER.test(text))continue;
  const colours=COLOURS.filter(c=>new RegExp("\\b"+c+"\\b","i").test(text));
  if(!colours.length)continue;
  const counted=[...text.toUpperCase().matchAll(/\b(\d{1,2})\s*[X×]\s*(BLACK|BROWN|BLUE|GREEN)\b/g)];
  const n=counted.length?counted.reduce((sum,m)=>sum+Number(m[1]),0):
    colours.length>1?colours.length:service.quantity==null?1:Number(service.quantity);
  if(!Number.isSafeInteger(n)||n<1||n>20)throw Error("unverified_current_bin_quantity");
  colours.forEach(c=>names.add(c));quantity+=n;
 }
 if(quantity>20)throw Error("oversized_current_bin_job");
 return {label:[...names].join(" + "),quantity};
}
export function makeScheduleState(){
 return {accounts:new Map(),jobIds:new Set(),records:0};
}
export function acceptScheduleRecord(state,row){
 if(!row||typeof row!=="object")throw Error("invalid_backup_record");
 state.records++;
 if(row.resourceType!=="customers"||row._deleted||row.state!=="active")return;
 const id=String(row._id||"").toLowerCase();
 if(!UUID.test(id)||state.accounts.has(id))throw Error("duplicate_or_invalid_active_customer");
 if(!row.jobs||typeof row.jobs!=="object"||Array.isArray(row.jobs))throw Error("missing_current_job_dictionary");
 const jobs=[];
 for(const [key,job] of Object.entries(row.jobs)){
  if(!job||typeof job!=="object")throw Error("invalid_current_job");
  if(job._deleted||job.isQuote||job.state==="inactive")continue;
  if(job.frequencyType!==2||job.frequencyInterval!==4)continue;
  if(job.state!=null&&job.state!=="active")throw Error("unknown_current_job_state");
  const jobId=String(job._id||"").toLowerCase();
  if(!UUID.test(jobId)||key.toLowerCase()!==jobId||
     String(job.customerId||"").toLowerCase()!==id||state.jobIds.has(jobId))
    throw Error("conflicting_current_job_identity");
  state.jobIds.add(jobId);
  const {label,quantity}=binServices(job.services);
  if(!quantity)continue;
  jobs.push({jobId,label,quantity,active:true,intervalDays:28});
 }
 state.accounts.set(id,{customerId:id,complete:true,jobs:jobs.sort((a,b)=>a.jobId.localeCompare(b.jobId))});
}
export function finishScheduleImport(state,asOf){
 if(!validDay(asOf)||state.records<1||state.accounts.size<1||state.accounts.size>5000)
   throw Error("incomplete_current_schedule_source");
 const accounts=[...state.accounts.values()].sort((a,b)=>a.customerId.localeCompare(b.customerId));
 return {version:1,asOf,accounts};
}
