// Owner-only one-time import of PRIVATE Customer HQ cleaning history.
// No private Squeegee records or raw customer-email CSV are committed to GitHub.
// Production owner only; no calls that create or edit customers, jobs, or payments.
import guard from "./lib/squeegeeProductionGuard.js";
import session from "./lib/leaderboardOwnerAuth.js";
import hq from "./lib/customerHQ.js";
import nameConsents from "./lib/squeegeeLeaderboardNameConsent.js";
import {getStore} from "@netlify/blobs";
import crypto from "node:crypto";
import uploadCsrf from "./lib/leaderboardOwnerCsrf.js";
import overdue from "./lib/squeegeeOverduePenalty.js";
import scheduleCache from "./lib/christmasYearReviewScheduleStore.js";

const PATH="/leaderboard-admin/upload";
const HOST="https://nibing.uy";
const escape=x=>String(x??"").replace(/&/g,"&amp;")
  .replace(/</g,"&lt;").replace(/>/g,"&gt;")
  .replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const headers={
  "Content-Type":"text/html; charset=utf-8",
  "Cache-Control":"private, no-store",
  "X-Robots-Tag":"noindex, nofollow, noarchive",
  "X-Content-Type-Options":"nosniff",
  "Referrer-Policy":"no-referrer",
  "Content-Security-Policy":"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self' https://raw.githubusercontent.com; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};
function page(html,status=200,extraHeaders={}){
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>Customer HQ • Private History Setup</title>'+
    '<script type="module" src="/leaderboard-admin-sqg-import-20261128.mjs?v=20261205-review"></script>'+
    '<style>body{background:#121728;color:white;font:16px/1.5 system-ui;'+
    'margin:0;padding:18px}main{max-width:620px;margin:auto}h1{font-size:27px}'+
    'section{padding:16px;margin:16px 0;background:#28334c;border-left:4px solid #f7c948}'+
    'button,input{font:inherit;width:100%;box-sizing:border-box;padding:12px;margin:9px 0}'+
    'button{background:#f7c948;color:#171717;border:0;font-weight:800}'+
    'a{color:#f7c948}small{color:#ddd}</style><main>'+
    '<h1>NI Bin Guy • Customer HQ Setup</h1>'+html+
    '<p><small>Owner-only live leaderboard admin. Customer account data remains in private Netlify storage; it is not added to the public website or GitHub.</small></p>'+
    '</main>',{status,headers:{...headers,...extraHeaders}});
}
// Deliberately log and show only fixed, non-identifying validation codes.
// Do not log the uploaded backup, customer names, IDs, email, cookies or body.
const OWNER_IMPORT_CODES=new Set([
  "per_job_history_source_invalid_or_stale","per_bin_customer_invalid",
  "per_bin_duplicate_customer","per_job_summary_invalid",
  "per_job_cross_customer_conflict","per_job_events_missing",
  "per_job_event_invalid","per_job_points_mismatch",
  "per_job_streak_mismatch","per_job_summary_mismatch",
  "per_job_reconciliation_failed","five_nov_paid_bin_audit_mismatch",
  "invalid_hq_source","unverified_per_bin_consent_source",
  "invalid_portal_consents_source","mismatched_portal_consents_source",
  "incomplete_portal_consents_source","unexpected_ranked_hq_customer",
  "hq_event_validation_failed","hq_history_balance_mismatch",
  "hq_customer_validation_failed","hq_public_score_mismatch",
  "overdue_evidence_invalid","overdue_pending_job_invalid",
  "overdue_zero_balance_conflict","overdue_previous_ledger_invalid",
  "overdue_settled_job_invalid","overdue_settled_job_not_late",
  "overdue_settled_job_reopened",
  "overdue_occurrence_due_date_changed","overdue_penalty_would_decrease",
  "overdue_previous_policy_unrecognised",
  "hq_active_leaderboard_reconciliation_failed"
]);
function safeImportReason(err){
  const code=err instanceof Error?err.message:"";
  return OWNER_IMPORT_CODES.has(code)?code:"unexpected_failure";
}
function importFailure(stage,err){
  const safeStage=["parse_json","verify_history","load_previous","load_consents",
    "prepare_consents","save_consents","save_history","calculate_overdue"].includes(stage)?stage:"upload";
  const reason=safeImportReason(err);
  console.warn("preview77_private_hq_import_rejected",safeStage,reason);
  const verification=safeStage==="parse_json"||safeStage==="verify_history";
  const message=verification?
    "The backup was unpacked but its private scoring file did not pass the independent job-history checks.":
    "The private update could not be completed or verified.";
  const guidance=verification?
    "Your previous verified cleaning XP remains unchanged. The owner can report the diagnostic below; do not alter or extract customer records.":
    "Please do not assume that the new scores were saved. Check the private import summary before retrying.";
  const diagnostic=safeStage+" / "+reason;
  return page('<section><strong>IMPORT NOT APPLIED</strong><p>'+message+
    '</p><p>'+guidance+'</p><p><b>Diagnostic:</b> <code>'+
    escape(diagnostic)+'</code></p><p><a href="/leaderboard-admin/upload">'+
    'Return to customer-history import</a></p></section>',
    verification?422:503,{"X-Private-Import-Reason":diagnostic});
}
function scope(req,ctx){return {
  hostname:new URL(req.url).hostname,
  deployContext:ctx?.deploy?.context,
  siteId:ctx?.site?.id,
};}
export default async function handler(request,ctx){
  const runtime=scope(request,ctx);
  if(!guard.isVerifiedProductionScope(runtime))
    return new Response("Not found",{status:404});
  if(!["GET","POST"].includes(request.method))
    return new Response("Method not allowed",{status:405});
  const cookie=session.fromHeader(request.headers.get("cookie"));
  if(!session.validCookie(cookie,process.env,Date.now(),runtime))
    return request.method==="GET"?
      page('<section><strong>Owner sign-in required</strong><p>Request your regular emailed owner access code before uploading the private customer history.</p>'+
        '<p><a href="/leaderboard-admin/login?returnTo='+
        encodeURIComponent(PATH)+'">Sign in with my owner code</a></p></section>',403):
      page("<section>Session expired. No file processed.</section>",403);
  const csrfToken=uploadCsrf.tokenForOwnerSession(cookie,process.env);
  if(!csrfToken)return page("<section>Secure upload form is temporarily unavailable. No customer information was changed.</section>",503);
  const store=getStore({name:hq.DATA_STORE,consistency:"strong"});
  if(request.method==="GET"){
    let existing=null;
    try{existing=await store.get(hq.DATA_KEY,{type:"json",consistency:"strong"});}
    catch{return page("<section>Private storage temporarily unavailable. No changes made.</section>",503);}
    if(new URL(request.url).searchParams.get("referenceMap")==="1"){
      // Owner-only proof that an older cleaning occurrence was already
      // verified paid in the LAST imported snapshot. A new unpaid invoice
      // must not make a previously settled service suddenly unpaid again.
      // Job IDs never enter public leaderboard responses.
      const records=Array.isArray(existing?.accounts)
        ?existing.accounts.map(a=>({id:a.id,ref:a.ref,
          firstName:a.firstName,town:a.town,
          paidJobDays:Array.isArray(a.jobs)&&Array.isArray(a.events)
            ?[...new Set(a.events.filter(e=>e?.event==="paid_completed_clean"&&
              Number.isSafeInteger(e.j)&&a.jobs[e.j]?.id)
              .map(e=>a.jobs[e.j].id+":"+e.date))]:[]})): [];
      return new Response(JSON.stringify({sourceAsOf:existing?.asOf||null,records}),{
        status:200,headers:{
          "Content-Type":"application/json; charset=utf-8",
          "Cache-Control":"private, no-store, max-age=0",
          "X-Robots-Tag":"noindex, nofollow",
          "X-Content-Type-Options":"nosniff",
          "Referrer-Policy":"no-referrer"
        }
      });
    }
    const summary=existing?.summary;
    const perJobReady=existing?.scoringVersion===
      "2026-11-streak-20-plus-1-per-job-per-paid-bin-v3";
    const eligible=hq.eligibleRankedEmailAccounts(existing);
    return page('<section><strong>'+(summary?"PRIVATE HISTORY IMPORTED":"NOT IMPORTED")+
      '</strong><p>'+(summary?
        'Active customer records: '+summary.activeAccounts+
        ' · Verified paid physical bins: '+(summary.verifiedPaidBins??'Not available')+
        ' · Verified cleaning XP: '+(summary.allHistoricalPoints??'Not available')+
        ' · Ranked customers with an email: '+(eligible?.count??'Unverified')+
        ' · Email-eligible cleaning XP: '+(eligible?.historicalPoints??'Unverified')+
        ' · Unranked due to no email: '+(eligible?summary.rankedCustomers-eligible.count:'Unverified')+
        ' · Cleaning history events: '+summary.historyEvents+
        ' · Active accounts with registered email: '+summary.emailAvailable+
        ' · Shared-email conflicts held for review: '+summary.duplicateEmailCount+
        ' · Overdue XP deductions: '+(summary.overduePenaltyPoints??'Awaiting corrected import')+
        ' · Historical late-paid jobs: '+(summary.historicalLatePaidJobs??'Awaiting corrected import')+
        ' · Source: '+escape(existing.asOf):
        'Upload the latest private Customer HQ JSON prepared from the verified Squeegee backup. Only an owner can replace cleaning scores. No customer can sign in until history is privately imported.')+
      '</p>'+(summary?'<p><strong>STREAK SCORING:</strong> '+
        (perJobReady?'PER SQUEEGEE JOB — CORRECTED':
          'OLDER CUSTOMER-WIDE CALCULATION — REIMPORT REQUIRED')+'</p>':'')+'</section>'+
      '<section><h2>Upload your normal Squeegee backup</h2><p><small>Importer revision: 5 December 2026 — cleaning history and Year in Review together</small></p>'+
      '<form id="hq-history-upload-form" method="post" enctype="multipart/form-data" action="'+PATH+'">'+
      '<input type="hidden" name="csrf" value="'+escape(csrfToken)+'">'+
      '<label for="hq-history-file">Choose your latest Squeegee .sqg backup</label>'+
      '<input id="hq-history-file" type="file" name="history" accept=".sqg,application/octet-stream,.json,application/json" aria-describedby="hq-upload-help hq-upload-error" required>'+
      '<p id="hq-upload-help"><small>Select the manual backup downloaded from Squeegee (usually about 30 MB). Your browser unpacks and checks it on your phone, then privately saves the verified customer-score history and current four-weekly subscription summary. One backup updates both the leaderboard and the Year in Review. No more JSON conversion or separate spreadsheet is needed. Keep this tab open during processing. The original backup is not uploaded.</small></p>'+
      '<p id="hq-upload-error" role="alert" aria-live="assertive"></p>'+
      '<progress id="hq-upload-progress" value="0" max="100" style="width:100%;display:none"></progress>'+
      '<button id="hq-import-button" type="submit" disabled>Process backup and update leaderboard &amp; Year in Review</button></form>'+
      '<p><small>The usual Squeegee archive can be up to 65 MB. The reduced history must fit below 3.8 MB and the separate subscription summary below 1.7 MB. Both are submitted automatically from the same selected backup. Customer names, emails, invoices and raw backup files are never sent to the archive decoder. Updated scores replace the last verified snapshot without doubling points, and existing withdrawals are preserved.</small></p></section>'+
      '<p><a href="/leaderboard-admin">← Back to Leaderboard Admin</a></p>'+
      '<p><a href="/customer-hq?ntl-drawer-state=hidden">Open Customer HQ</a></p>');
  }
  // Some Samsung/Android in-app browser uploads send Origin: null (or
  // omit Origin). Verify an unpredictable token tied to this exact signed
  // owner session instead of rejecting legitimate same-origin forms.
  let stage="upload";
  try{
    const size=Number(request.headers.get("content-length")||0);
    if(!Number.isFinite(size)||size>4_200_000)
      return page("<section>The selected file is too large. No customer data was imported.</section>",413);
    const form=await request.formData();
    if(!uploadCsrf.isAllowedOwnerUpload({
      cookie,token:form.get("csrf"),env:process.env,headers:request.headers,
    }))return page('<section>The secure upload session was not verified. No customer data was imported. '+
      '<a href="'+PATH+'">Return to the import form and select the file again.</a></section>',403);
    // The browser processes the original archive just once. Its second small
    // request saves the schedule only after the normal history import has
    // succeeded, binding it to that exact private blob revision.
    if(form.get("action")==="save_review_schedule"){
      try{
        const scheduleFile=form.get("schedule");
        const revision=form.get("historyRevision");
        if(!scheduleFile||typeof scheduleFile.text!=="function"||
           scheduleFile.size<50||scheduleFile.size>1_700_000||
           typeof revision!=="string"||!revision||revision.length>256)
          return page("<section>Invalid Year in Review schedule. The cleaning history may already be updated; retry the same backup.</section>",400);
        const current=await store.getWithMetadata(hq.DATA_KEY,{type:"json",consistency:"strong"});
        if(!current?.data||current.etag!==revision)
          return page("<section>The imported history changed before the subscription summary could be saved. Reimport the latest backup.</section>",409);
        const schedule=JSON.parse(await scheduleFile.text());
        const privateStore=getStore({name:scheduleCache.STORE,consistency:"strong"});
        const clean=await scheduleCache.saveSchedule(privateStore,{schedule,snapshot:current.data,revision});
        const confirmed=await scheduleCache.loadSchedule(privateStore,{snapshot:current.data,revision});
        const latest=await store.getWithMetadata(hq.DATA_KEY,{type:"json",consistency:"strong"});
        if(!confirmed||latest?.etag!==revision)
          return page("<section>Cleaning history was imported, but the current subscription summary could not be confirmed. Retry the same backup.</section>",409);
        const active=clean.accounts.filter(a=>a.jobs.length>0);
        const bins=active.reduce((sum,a)=>sum+a.jobs.reduce((n,j)=>n+j.quantity,0),0);
        return page('<section><strong>LEADERBOARD &amp; YEAR IN REVIEW UPDATED</strong>'+
          '<p>Verified backup date: '+escape(current.data.asOf)+
          ' · Imported active customers: '+current.data.accounts.length+
          ' · Verified paid bins: '+(current.data.summary?.verifiedPaidBins??"Not available")+
          ' · Active four-weekly customers: '+active.length+
          ' · Active four-weekly bins: '+bins+'</p>'+
          '<p>Cleaning history and current subscription data are saved privately. No duplicate points have been added, and no Squeegee records or emails were changed.</p>'+
          '<p>You can now preview customer reviews without uploading the backup again.</p></section>'+
          '<p><a href="/leaderboard-admin">← Back to Leaderboard Admin</a></p>'+
          '<p><a href="/leaderboard-admin/christmas-review/batches">OPEN 2026 YEAR IN REVIEW →</a></p>');
      }catch{
        return page("<section>Cleaning history may already be saved, but the Year in Review subscription summary was not confirmed. Retry the same original backup; existing verified scores will not be duplicated.</section>",409);
      }
    }
    const file=form.get("history");
    if(!file||typeof file.text!=="function"||file.size<100||
       file.size>3_800_000)
      return page("<section>Choose the prepared private Customer HQ JSON (under 3.8 MB). The original Squeegee .sqg backup is not supported by this form.</section>",400);
    if(typeof file.name!=="string"||!/\.json$/i.test(file.name))
      return page("<section>You selected a Squeegee backup or another unsupported file. Please select the prepared Customer HQ .json file instead. No customer records were changed.</section>",415);
    const source=await file.text();
    stage="parse_json";
    const parsed=JSON.parse(source);
    stage="verify_history";
    const validated=hq.validateSource(parsed);
    stage="load_previous";
    const previousRecord=await store.getWithMetadata(hq.DATA_KEY,{type:"json",consistency:"strong"});
    const previous=previousRecord?.data||null;
    if(previous?.asOf && validated.asOf<previous.asOf)
      return page("<section>Older customer history cannot replace newer data.</section>",409);
    stage="calculate_overdue";
    // Historical paidDate is authoritative for settled-invoice penalties;
    // a zero account balance only stops NEW deductions.
    // Old snapshot penalties are reconciled by stable occurrence ID.
    if([overdue.VERSION,...overdue.LEGACY_VERSIONS]
       .includes(previous?.penaltySourceVersion) &&
       validated.penaltySourceVersion!==overdue.VERSION)
      throw Error("overdue_evidence_invalid");
    const previousById=new Map((previous?.accounts||[])
      .filter(a=>typeof a?.id==="string").map(a=>[a.id,a]));
    let totalPenalty=0,totalOpen=0,totalSettled=0;
    const withOverdue=validated.penaltySourceVersion===overdue.VERSION
      ?{...validated,accounts:validated.accounts.map(account=>{
        const earlier=previousById.get(account.id);
        const prior=earlier?.ref===account.ref?earlier.penaltyLedger||[]:[];
        const open=account.outstandingJobs||[];
        const settled=account.settledJobs||[];
        const ledger=overdue.reconcileLedger(prior,open,validated.asOf,settled,
          prior.length?previous?.penaltySourceVersion:overdue.VERSION);
        const penaltyPoints=overdue.penaltyTotal(ledger);
        totalPenalty+=penaltyPoints;totalOpen+=open.length;
        totalSettled+=settled.length;
        return {...account,penaltyLedger:ledger,penaltyPoints};
      })}:validated;
    const scored={...withOverdue,summary:{...withOverdue.summary,
      overduePenaltyPoints:totalPenalty,outstandingJobs:totalOpen,
      historicalLatePaidJobs:totalSettled}};
    const hash=crypto.createHash("sha256").update(source).digest("hex");
    // Re-importing the same backup with a NEW scoring policy must refresh
    // the private ledger. Only skip an exact repeat under the same policy.
    if(previous?.sourceHash===hash && previous?.penaltySourceVersion===overdue.VERSION &&
       previous?.scoringVersion===validated.scoringVersion)
      return page("<section>Already imported — no duplicate points awarded.</section>"+
        '<p><a href="'+PATH+'">Return to setup</a></p>',200,
        previousRecord?.etag?{"X-Year-Review-History-Revision":previousRecord.etag}:{});
    // Save the refreshed permissions before the refreshed history. Any
    // mismatch of source dates hides public names, including withdrawals.
    // A withheld or withdrawn customer never becomes public on refresh.
    const consentStore=getStore({name:nameConsents.STORE_NAME,consistency:"strong"});
    stage="load_consents";
    const oldConsent=await consentStore.getWithMetadata(nameConsents.KEY,{
      type:"json",consistency:"strong"
    });
    stage="prepare_consents";
    const nextConsent=nameConsents.initialiseFromPrivateCustomerHQ(
      scored,oldConsent?.data||null);
    stage="save_consents";
    const permissionsSaved=await consentStore.setJSON(
      nameConsents.KEY,nextConsent,oldConsent?.etag
        ?{onlyIfMatch:oldConsent.etag}:{onlyIfNew:true}
    );
    if(permissionsSaved?.modified!==true)
      return page("<section>Leaderboard consent records changed elsewhere. No private history was replaced. Please try again.</section>",409);
    stage="save_history";
    const saved=await store.setJSON(hq.DATA_KEY,{
      ...scored,sourceHash:hash,importedAt:new Date().toISOString()
    },previousRecord?.etag?{onlyIfMatch:previousRecord.etag}:{onlyIfNew:true});
    if(saved?.modified!==true)
      return page("<section>Unable to save private history. Public scoring is withheld until a successful retry.</section>",503);
    return page('<section><strong>PRIVATE CUSTOMER HQ HISTORY READY</strong>'+
      '<p>Validated '+validated.summary.activeAccounts+' active customers, '+
      validated.summary.verifiedPaidBins+' fully paid physical bins, '+
      validated.summary.allHistoricalPoints+' cleaning XP (calculated separately per recurring Squeegee job) and '+
      validated.summary.historyEvents+' clean history entries. '+
      ' Verified overdue XP deductions: '+totalPenalty+
      ' across '+totalSettled+' historically late-paid jobs and '+totalOpen+
      ' currently unpaid jobs (28 days free, then 1 XP per overdue job per day). '+
      validated.summary.rankedWithEmail+' ranking-eligible customers have an email, '+
      'representing '+validated.summary.rankedWithEmailPoints+' cleaning XP. '+
      'No Squeegee customer/job/payment was changed.</p>'+
      '<p>Customer HQ uses the updated private history. '+
      'No-email accounts are excluded from the public leaderboard but their historical XP is retained. '+
      validated.summary.duplicateEmailCount+' shared-email addresses require manual identity verification for portal sign-in.</p></section>'+
      '<p><a href="/leaderboard-admin">← Back to Leaderboard Admin</a></p>'+
      '<p><a href="/customer-hq?ntl-drawer-state=hidden">Open Customer HQ</a></p>',200,
      saved?.etag?{"X-Year-Review-History-Revision":saved.etag}:{});
  }catch(error){
    return importFailure(stage,error);
  }
}
// Netlify's static route manifest requires a literal path here, not PATH.
export const config={path:"/leaderboard-admin/upload"};
