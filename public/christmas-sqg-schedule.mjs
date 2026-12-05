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
 return {accounts:new Map(),jobIds:new Set(),skips:new Map(),records:0};
}
// Map only known, non-sensitive Squeegee labels. Arbitrary notes, including
// personal circumstances, must never leave the owner's device.
export function skipCategory(reason){
 const value=typeof reason==="string"?reason.toLowerCase().trim().replace(/['’]/g,"").replace(/\s+/g," "):"";
 if(["not empty","visited but bin wasnt empty","visited but bins were not empty"].includes(value))return "not_empty";
 if(value==="not out")return "not_out";
 if(["bin wasnt empty/out","brown bin wasnt empty/out"].includes(value))return "empty_or_out";
 if(value==="visited but bin wasnt accessible")return "access";
 if(["holiday","customer on holiday"].includes(value))return "holiday";
 if(value==="storm")return "weather";
 if(value==="customer (not this week)")return "requested";
 return "other";
}
function acceptSkippedVisit(state,row){
 if(row._deleted||row.status!==2)return;
 const date=String(row.isoDueDate||row.isoCompletedDate||"").slice(0,10);
 if(!validDay(date)||!date.startsWith("2026-"))return;
 const customerId=String(row.customerId||"").toLowerCase();
 const jobId=String(row.jobId||row.job?._id||row.job?.id||"").toLowerCase();
 if(!UUID.test(customerId)||!UUID.test(jobId))return;
 let skips=state.skips.get(customerId);
 if(!skips){skips=new Map();state.skips.set(customerId,skips);}
 const key=jobId+":"+date,category=skipCategory(row.skipReason);
 // The services attached to this occurrence are stronger evidence than the
 // current job configuration, which may have changed since the skipped day.
 let label=null,quantity=null;
 try{
  const bins=binServices(row.services);
  if(bins.quantity>0&&bins.label){label=bins.label.split(" + ").sort().join(" + ");quantity=bins.quantity;}
 }catch{/* A missing or ambiguous service is not a reason to invent a bin. */}
 const previous=skips.get(key);
 const labelUnverified=previous?.labelUnverified===true||!!previous&&((previous.label??null)!==label||(previous.quantity??null)!==quantity);
 if(labelUnverified){label=null;quantity=null;}
 // Only allowlisted colour labels; never retain raw descriptions or notes.
 skips.set(key,{jobId,date,category:previous&&previous.category!==category?"other":category,
  ...(label?{label,quantity}:labelUnverified?{labelUnverified:true}:{})});
}
export function acceptScheduleRecord(state,row){
 if(!row||typeof row!=="object")throw Error("invalid_backup_record");
 state.records++;
 if(row.resourceType==="joboccurrences"){acceptSkippedVisit(state,row);return;}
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
 const accounts=[...state.accounts.values()].sort((a,b)=>a.customerId.localeCompare(b.customerId)).map(a=>({...a,skipDetails:[...(state.skips.get(a.customerId)?.values()||[])].filter(s=>s.date<=asOf).sort((x,y)=>x.date.localeCompare(y.date)||x.jobId.localeCompare(y.jobId))}));
 return {version:1,asOf,accounts};
}
