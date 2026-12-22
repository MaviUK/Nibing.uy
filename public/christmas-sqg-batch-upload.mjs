// Read the original .sqg only on the owner's device. The file input has
// NO name; a normal form post cannot transmit the raw archive. Only the
// reduced schedule JSON is attached to the authenticated planner request.
const form=document.getElementById("christmas-schedule-form");
const raw=document.getElementById("christmas-backup");
const prepared=document.getElementById("christmas-schedule-json");
const status=document.getElementById("christmas-schedule-status");
if(form&&raw&&prepared&&status){
 let busy=false;
 form.addEventListener("submit",async event=>{
  const file=raw.files?.[0];
  if(!file||busy){if(busy)event.preventDefault();return;}
  event.preventDefault();
  if(form.querySelector('[name="verified"]')?.checked!==true){
   status.textContent="Confirm that this is the complete current backup.";
   return;
  }
  if(!/\.sqg$/i.test(file.name)||file.size<10000||file.size>65000000){
   status.textContent="Select a genuine Squeegee .sqg backup under 65 MB.";return;
  }
  busy=true;let worker;
  try{
   const submitter=event.submitter;
   status.textContent="Opening your backup locally.";
   const result=await new Promise((resolve,reject)=>{
    worker=new Worker("/leaderboard-admin-sqg-worker-20261128.mjs",{type:"module"});
    worker.onerror=()=>reject(Error("The private decoder could not start."));
    worker.onmessage=e=>{
     const message=e.data||{};
     if(message.type==="progress")status.textContent=message.stage+" ("+message.percent+"%)";
     else if(message.type==="error")reject(Error(message.message||"Backup validation failed."));
     else if(message.type==="complete")resolve(message.result?.schedule);
    };
    worker.postMessage({file,scheduleOnly:true});
   });
   if(result?.version!==1||!Array.isArray(result.accounts)||!result.accounts.length)
    throw Error("No verified schedule was extracted. Refresh this page.");
   const json=new File([JSON.stringify(result)],"private-four-weekly-schedule.json",{type:"application/json"});
   if(json.size>1700000)throw Error("The reduced schedule exceeds the supported size.");
   const transfer=new DataTransfer();transfer.items.add(json);prepared.files=transfer.files;
   raw.value="";busy=false;
   status.textContent="Verified schedule ready. Submitting the reduced summary only.";
   form.requestSubmit(submitter||undefined);
  }catch(error){
   status.textContent="No raw backup uploaded. "+(error?.message||"Unable to extract the schedule.");
  }finally{worker?.terminate();busy=false;}
 });
}

// Copy the decoded textarea value, including the Squeegee merge fields.
const copyButton=document.getElementById("copy-bulk-html");
const bulkHtml=document.getElementById("bulk-email-html");
const copyStatus=document.getElementById("bulk-copy-status");
if(copyButton&&bulkHtml&&copyStatus){
 copyButton.addEventListener("click",async()=>{
  copyStatus.textContent="";
  try{
   await navigator.clipboard.writeText(bulkHtml.value);
   copyStatus.textContent="HTML copied. Paste it into Squeegee.";
  }catch{
   bulkHtml.focus({preventScroll:true});
   bulkHtml.select();
   bulkHtml.setSelectionRange(0,bulkHtml.value.length);
   copyStatus.textContent="HTML selected. Choose Copy on your device, then paste into Squeegee.";
  }
 });
 copyButton.hidden=false;
}
