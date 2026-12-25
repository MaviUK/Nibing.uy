import crypto from "node:crypto";
// Preview 1: private NI Bin Guy Customer HQ. Passwordless email OTP tied to
// an existing, currently active Squeegee customer, with a private points ledger.
// Never exposes a customer by selecting a public leaderboard row.
import {getStore} from "@netlify/blobs";
import {Resend} from "resend";
import api from "./lib/squeegeeApiV3.js";
import prodGuard from "./lib/squeegeeProductionGuard.js";
import aliasGuest from "./lib/publicAliasGuestCheck.js";
import {createProductionClient} from "./lib/squeegeeProductionApi.js";
import auth from "./lib/customerHQ.js";
import nameConsents from "./lib/squeegeeLeaderboardNameConsent.js";
import {canonicalLegacyRef} from "./lib/squeegeeActiveLeaderboardImport.js";
import historicalBoards from "./lib/squeegeeActiveLeaderboardImport.js";
import personalRanks from "./lib/squeegeePersonalLeaderboard.js";
import merge from "./lib/arcadeCustomerMerge.js";
import christmasReview from "./lib/christmasYearReview.js";
import christmasPng from "./lib/christmasYearReviewPng.js";
import christmasTokens from "./lib/christmasYearReviewTokens.js";
import christmasSchedule from "./lib/christmasYearReviewScheduleStore.js";
import binHistory from "./lib/squeegeePreviewBinHistory.js";

const PREVIEW_ORIGIN="https://deploy-preview-77--nibinguy.netlify.app";
const LIVE_ORIGIN="https://nibing.uy";
const PATH="/api/customer-hq";
const headers={
  "Content-Type":"application/json; charset=utf-8",
  "Cache-Control":"private, no-store, max-age=0",
  "Pragma":"no-cache",
  "X-Robots-Tag":"noindex, nofollow, noarchive",
  "X-Content-Type-Options":"nosniff",
  "Referrer-Policy":"no-referrer",
  "Vary":"Cookie",
};
const respond=(status,payload,extra={})=>new Response(JSON.stringify(payload),{
  status,headers:{...headers,...extra}
});
function scope(request,ctx) {
  return {hostname:new URL(request.url).hostname,
    deployContext:ctx?.deploy?.context,siteId:ctx?.site?.id};
}
function readContext(request,ctx,env=process.env) {
  const runtime=scope(request,ctx);
  if(api.isExactPreview1(env,runtime))
    return {origin:PREVIEW_ORIGIN,reader:api,mode:"preview"};
  if(!prodGuard.isVerifiedProductionScope(runtime) ||
     env.N64_PRODUCTION_CUSTOMER_HQ_ENABLED!=="true" ||
     env.SQUEEGEE_PRODUCTION_READ_ENABLED!=="true" ||
     !auth.secret(env))return null;
  return {origin:LIVE_ORIGIN,mode:"production",
    reader:createProductionClient({env,scope:runtime})};
}
const dataStore=()=>getStore({name:auth.DATA_STORE,consistency:"strong"});
const authStore=()=>getStore({name:auth.AUTH_STORE,consistency:"strong"});
const consentStore=()=>getStore({name:nameConsents.STORE_NAME,consistency:"strong"});
const activityStore=()=>getStore({name:merge.STORE,consistency:"strong"});
const arcadeStores=()=>({
  publicStore:getStore({name:"n64-preview-arcade-public",consistency:"strong"}),
  privateStore:getStore({name:"n64-preview-arcade-private",consistency:"strong"}),
  linkStore:getStore({name:"n64-preview1-squeegee-player-links",consistency:"strong"}),
});
const rankingStores=()=>{
  const {publicStore,privateStore,linkStore}=arcadeStores();
  return {public:publicStore,private:privateStore,links:linkStore,
    activity:activityStore(),
    history:getStore({name:historicalBoards.BLOB_STORE,consistency:"strong"})};
};
async function currentlyActive(id,email,reader=api){
  const row=await reader.getCustomer(id);
  return auth.validateApiCustomer(row,{id,email});
}
async function linkedWebsiteXP(customerId) {
  // Only a unique verified immutable UUID link can contribute booking XP.
  // Two website players for one Squeegee customer are held for review.
  const empty={points:0,progressXP:0,bookingAwards:[]};
  try {
    const {publicStore,privateStore,linkStore}=arcadeStores();
    const list=await linkStore.list({prefix:"player:"});
    const matches=[];const keys=Array.isArray(list?.blobs)?list.blobs:[];
    if(keys.length>5000)return empty;
    for(const {key} of keys){
      if(!/^player:[a-f0-9]{64}$/.test(String(key||"")))continue;
      const link=await linkStore.get(key,{type:"json"});
      if(link?.verified===true&&link.squeegeeId===customerId){
        matches.push(key);
        if(matches.length>1)return empty;
      }
    }
    if(matches.length!==1)return empty;
    const [player,privatePlayer]=await Promise.all([
      publicStore.get(matches[0],{type:"json"}),
      privateStore.get(matches[0],{type:"json"})
    ]);
    return {
      points:Number.isSafeInteger(player?.points)?Math.min(player.points,100000):0,
      progressXP:Number.isSafeInteger(privatePlayer?.progressXP)
        ?privatePlayer.progressXP:0,
      bookingAwards:Array.isArray(privatePlayer?.bookingAwards)?
        privatePlayer.bookingAwards:[],
      // These are dates of the SOURCE ACCOUNT RECORD, not original dates
      // for every old booking or achievement included in the balance.
      lastUpdatedAt:privatePlayer?.lastUpdatedAt||player?.lastUpdatedAt||null,
      enrolledAt:privatePlayer?.enrolledAt||null,
      createdAt:player?.createdAt||null,
    };
  }catch{return empty;}
}
async function customerWebsiteRewards(customerId){
  const [linked,record]=await Promise.all([
    linkedWebsiteXP(customerId),
    merge.readActivityRecord(activityStore(),customerId),
  ]);
  const balance=merge.activityBalance(record);
  const websiteXp=merge.combinedWebsiteXP({
    linkedPoints:linked.points,linkedProgressXP:linked.progressXP,
    portalActivityXP:balance.legacyXP,portalPeriodicXP:balance.periodicXP,
  });
  const history=merge.activityHistory(record);
  // Existing player totals are verifiable, but the old site did not retain
  // per-reward dates. Show the date of the saved record, distinctly labelled.
  const recordedAt=merge.recordedAtFrom(linked);
  const recordDate=merge.ukDay(Date.parse(recordedAt));
  const recordedDateFields={
    date:recordDate,dateKind:"recorded",earnedAt:null,recordedAt,
  };
  const earlierLevelPoints=Math.max(0,
    Math.min(linked.points,linked.progressXP)-balance.legacyXP);
  if(earlierLevelPoints){
    history.push({source:"website",category:"website_activity",
      label:"Earlier website achievements",...recordedDateFields,
      points:earlierLevelPoints,
      note:"Exact earning dates not saved; this is the previous account record date"});
  }
  // Legacy player balance = confirmed bookings + already credited levels.
  // New bookings have their own verified server-side history; older bookings
  // without a date are presented as one clearly labelled carry-forward.
  let remaining=Math.max(0,linked.points-
    Math.min(linked.points,linked.progressXP));
  for(const award of linked.bookingAwards){
    if(!award || typeof award.id!=="string" ||
       !Number.isSafeInteger(award.points)||award.points<=0||
       award.points>remaining)continue;
    remaining-=award.points;
    const earnedAt=typeof award.at==="string"&&
      Number.isFinite(Date.parse(award.at))?award.at:null;
    const binCount=Number.isSafeInteger(award.binCount)&&
      award.binCount>0?award.binCount:null;
    history.push({source:"website",category:"website_booking",
      label:"Confirmed website booking"+(binCount?
        " · "+binCount+" bin"+(binCount===1?"":"s"):""),
      ...(earnedAt?{
        date:merge.ukDay(Date.parse(earnedAt)),dateKind:"earned",earnedAt,
      }:{
        ...recordedDateFields,
        note:"Exact booking date unavailable; using previous account record date",
      }),
      points:award.points});
  }
  if(remaining>0){
    history.push({source:"website",category:"website_booking",
      label:"Earlier confirmed website bookings",
      ...recordedDateFields,points:remaining,
      note:"Exact booking-by-booking dates unavailable; using previous account record date"});
  }
  return {websiteXp,history,achievementState:merge.achievementState(record)};
}
function allRewardsHistory(cleaningHistory,websiteHistory,summary,cleaningEvents,asOf){
  // Do not show old "recorded on" balances as paid XP history. Limit even
  // timestamped detail rows to the amount the verified yearly engine credited.
  const budgets=new Map();
  for(const [year,entry] of Object.entries(summary.yearly||{})){
    const clean=personalRanksAnnualCleaning(cleaningEvents,Number(year),asOf);
    const originalWeb=summary.grossWebsiteByYear?.[year];
    budgets.set(year,Number.isSafeInteger(originalWeb)&&originalWeb>=0
      ?originalWeb:Math.max(0,entry.points-clean));
  }
  const verified=[];
  for(const entry of Array.isArray(websiteHistory)?websiteHistory:[]){
    if(entry?.source!=="website" || typeof entry.earnedAt!=="string" ||
       entry.dateKind==="recorded" ||
       !Number.isSafeInteger(entry.points) || entry.points<=0)continue;
    const time=Date.parse(entry.earnedAt);
    if(!Number.isFinite(time) || time>Date.now()+60000)continue;
    const year=String(new Date(time).getUTCFullYear());
    const left=budgets.get(year)||0;
    if(left<entry.points)continue;
    budgets.set(year,left-entry.points);
    verified.push(entry);
  }
  // Verified earned cleans remain visible after an overdue deduction
  // reduces their current net-XP year to zero.
  const cleaning=Array.isArray(cleaningHistory)?cleaningHistory:[];
  return merge.sortedRewardsHistory(cleaning,verified);
}
function personalRanksAnnualCleaning(events,year,asOf){
  if(!Number.isInteger(year))return 0;
  return (Array.isArray(events)?events:[]).reduce((sum,event)=>
    event?.event==="paid_completed_clean" &&
    String(event.date||"").startsWith(String(year)+"-") &&
    event.date<=asOf && Number.isSafeInteger(event.points)
      ?sum+event.points:sum,0);
}
async function verifiedPersonalSummary(session,snapshot,sharedConsentPromise=null){
  const consent=sharedConsentPromise
    ? await sharedConsentPromise
    : await consentStore().get(nameConsents.KEY,{type:"json",consistency:"strong"});
  return personalRanks.getPersonalSummary({
    stores:rankingStores(),privateCustomers:snapshot,
    customerId:session.account.id,
    consentSnapshot:consent,secretKey:auth.secret(process.env)
  });
}

async function attachMatchedWebsiteBooking(session){
  // The email-code login has already verified an ACTIVE Squeegee record.
  // Linking an old booking still requires its exact full name and property.
  try{
    return await merge.linkVerifiedPortalAccount({
      account:session.account,liveCustomer:session.liveCustomer,
      ...arcadeStores()
    });
  }catch{return {linked:false,reason:"link_temporarily_unavailable"};}
}

async function consentChoice(customerId,sharedConsentPromise=null) {
  const saved=sharedConsentPromise
    ? await sharedConsentPromise
    : await consentStore().get(nameConsents.KEY,{type:"json",consistency:"strong"});
  const alias=canonicalLegacyRef(customerId);
  const choice=saved?.records?.find(r=>r.alias===alias);
  return {ready:!!choice,
    visible:choice?.consent==="granted"&&!choice.withdrawnAt&&
      choice.noticeVersion===nameConsents.NOTICE_VERSION,
    displayedFirstName:choice?.firstName||null};
}
async function lookupVerifiedSession(request,ledger,now=Date.now(),sharedSnapshot=null,reader=api) {
  const token=auth.cookieFromHeader(request.headers.get("cookie"));
  const record=await auth.readSession({authStore:ledger,token,now});
  if(!record)return null;
  const snapshot=sharedSnapshot ||
    await dataStore().get(auth.DATA_KEY,{type:"json",consistency:"strong"});
  const account=snapshot?.accounts?.find(x=>x.id===record.customerId);
  if(!account || !account.email ||
     auth.accountForEmail(snapshot,account.email)?.id!==account.id)return null;
  const liveCustomer=await reader.getCustomer(account.id);
  if(!auth.validateApiCustomer(liveCustomer,account))return null;
  return {account,token,liveCustomer};
}
async function sendLoginCode(email,code){
  if(!process.env.RESEND_API_KEY)
    throw new Error("customer_hq_email_not_configured");
  const resend=new Resend(process.env.RESEND_API_KEY);
  const result=await resend.emails.send({
    from:process.env.RESEND_FROM||"NI Bin Guy <noreply@nibing.uy>",
    to:email,
    subject:"Your NI Bin Guy Customer HQ sign-in code",
    text:"Your one-time NI Bin Guy Customer HQ code is: "+code+
      "\n\nIt expires in 10 minutes. The code only opens your cleaning points dashboard."+
      "\nDo not share your code. If you did not request it, you can ignore this email."+
      "\n\nNI Bin Guy",
  });
  if(result?.error)throw new Error("customer_hq_email_failed");
}
export default async function handler(request,context) {
  const access=readContext(request,context);
  if(!access){
    // Resolve the public XP HUD as a guest on the registered alias domains.
    // This must return before any private stores, sessions or Squeegee reads.
    if(aliasGuest.isAnonymousAliasScoreCheck(request,context))
      return respond(200,{ready:false,authenticated:false});
    return respond(404,{error:"not_found"});
  }
  if(!["GET","POST"].includes(request.method))
    return respond(405,{error:"method_not_allowed"});
  const ledger=authStore();
  try {
    if(request.method==="GET"){
      const view=new URL(request.url).searchParams.get("view");
      const savedHistory=view==="christmas-review"?await dataStore().getWithMetadata(auth.DATA_KEY,{type:"json",consistency:"strong"}):null;
      const snapshot=view==="christmas-review"?savedHistory?.data:await dataStore().get(auth.DATA_KEY,{type:"json",consistency:"strong"});
      if(view==="christmas-review"&&!binHistory.isBinSnapshot(snapshot))return respond(404,{error:"review_unavailable"});
      if(!snapshot)return respond(200,{ready:false,authenticated:false,
        loginMethod:"email_code",requiresCustomerIdentityCheck:true});
      const session=await lookupVerifiedSession(request,ledger,Date.now(),snapshot,access.reader);
      if(view==="christmas-review"){
        // Only the verified signed-in account can see dated skips; never
        // accept a customer reference from a query parameter for this view.
        if(!session)return respond(401,{error:"sign_in_required"});
        const saved=await christmasSchedule.loadSchedule(getStore({name:christmasSchedule.STORE,consistency:"strong"}),{snapshot,revision:savedHistory?.etag});
        const match=saved?.accounts.find(a=>a.customerId===session.account.id.toLowerCase());
        const subscriptions=match?.jobs.map(j=>({...j,customerId:session.account.id}))??null;
        const card=christmasReview.buildYearReview(session.account,subscriptions,{asOf:snapshot.asOf,skipDetails:match?.skipDetails??null});
        if(!christmasTokens.validReview(card))return respond(404,{error:"review_unavailable"});
        return new Response(new Uint8Array(christmasPng.renderYearReview(card,{detailedGrid:true})),{status:200,headers:{...headers,"Content-Type":"image/png","Netlify-CDN-Cache-Control":"no-store"}});
      }
      if(!session)return respond(200,{ready:true,authenticated:false,
        loginMethod:"email_code",sourceAsOf:snapshot.asOf});
      await attachMatchedWebsiteBooking(session);
      // Both the homepage card and full Customer HQ use the same verified
      // scoring; no old unallocated website XP is returned in either view.
      if(new URL(request.url).searchParams.get("view")==="rank-summary"){
        const summary=await verifiedPersonalSummary(session,snapshot);
        return respond(200,{ready:true,authenticated:true,summary});
      }
      const sharedConsent=consentStore().get(nameConsents.KEY,{
        type:"json",consistency:"strong"
      });
      const [rewards,visibility,summary]=await Promise.all([
        customerWebsiteRewards(session.account.id),
        consentChoice(session.account.id,sharedConsent),
        verifiedPersonalSummary(session,snapshot,sharedConsent)
      ]);
      const account=auth.publicAccount(session.account,0);
      return respond(200,{ready:true,authenticated:true,
        account:{...account,
          points:summary.points,cleaningPoints:summary.cleaningPoints,
          websiteXp:summary.websiteXp,
          achievementState:rewards.achievementState,
          rewardsHistory:allRewardsHistory(
            account.history,rewards.history,summary,
            session.account.events,snapshot.asOf)},
        leaderboard:{...visibility,
          noticeVersion:nameConsents.NOTICE_VERSION},
      });
    }
    if(request.headers.get("origin")!==access.origin)
      return respond(403,{error:"cross_site_request"});
    const raw=await request.text();
    if(raw.length>4500)return respond(400,{error:"invalid_request"});
    let body;try{body=JSON.parse(raw);}catch{return respond(400,{error:"invalid_json"});}
    const action=String(body?.action||"");
    if(action==="logout"){
      const cookie=auth.cookieFromHeader(request.headers.get("cookie"));
      await auth.revokeSession({authStore:ledger,token:cookie});
      return respond(200,{authenticated:false},{'Set-Cookie':auth.clearCookie()});
    }
    if(action==="request-code"){
      const snapshot=await dataStore().get(auth.DATA_KEY,{type:"json",consistency:"strong"});
      if(!snapshot)return respond(503,{error:"setup_not_complete"});
      const email=auth.normalizeEmail(body?.email);
      if(!email)return respond(400,{error:"invalid_email"});
      // Never reveal whether an email or customer account exists. The sent
      // challenge is indistinguishable from a fake challenge to the browser.
      let challengeId=null;
      const account=auth.accountForEmail(snapshot,email);
      // Internal-only troubleshooting: never log email, account identifiers,
      // OTPs, tokens, customer names, or the browser's submitted address.
      // Public responses MUST remain indistinguishable for unknown accounts.
      let internalOutcome=account?"live_identity_not_verified":"no_unique_snapshot_match";
      if(account){
        try{
          if(await currentlyActive(account.id,email,access.reader)){
            const sent=await auth.issueCode({env:process.env,authStore:ledger,
              account,send:sendLoginCode});
            if(sent.sent){
              challengeId=sent.challengeId;
              internalOutcome="otp_sent";
            }else{
              // Covers a 10-minute repeat throttle, conditional storage
              // write failure, or rejected provider send. No details leak.
              internalOutcome="otp_not_issued";
            }
          }
        }catch{
          // Includes a live Squeegee read error. Fail closed without
          // exposing the presence or state of any customer.
          internalOutcome="identity_lookup_failed";
        }
      }
      console.info("customer_hq_otp_outcome",internalOutcome);
      return respond(200,{accepted:true,
        challengeId:challengeId||crypto.randomBytes(16).toString("hex"),
        message:"If this address belongs to a verified active NI Bin Guy account, a code has been emailed.",
      });
    }
    if(action==="verify-code"){
      const customerId=await auth.verifyCode({
        env:process.env,authStore:ledger,
        challengeId:body?.challengeId,code:body?.code
      });
      if(!customerId)return respond(401,{error:"invalid_or_expired_code"});
      const snapshot=await dataStore().get(auth.DATA_KEY,{type:"json",consistency:"strong"});
      const account=snapshot?.accounts?.find(x=>x.id===customerId);
      if(!account?.email||!await currentlyActive(customerId,account.email,access.reader))
        return respond(401,{error:"account_cannot_be_verified"});
      const session=await auth.createSession({authStore:ledger,customerId});
      return respond(200,{authenticated:true},{
        "Set-Cookie":auth.setCookie(session.token,session.expiresAt)
      });
    }
    if(action==="sync-website-xp"){
      const session=await lookupVerifiedSession(request,ledger,Date.now(),null,access.reader);
      if(!session)return respond(401,{error:"sign_in_required"});
      if(!Array.isArray(body.claimed)||body.claimed.length>200 ||
         (body.events!==undefined&&(!Array.isArray(body.events)||body.events.length>100)))
        return respond(400,{error:"invalid_website_activity"});
      await attachMatchedWebsiteBooking(session);
      const saved=await merge.syncActivity({
        customerId:session.account.id,claimed:body.claimed,
        events:Array.isArray(body.events)?body.events:[],
        store:activityStore(),
      });
      const [rewards,summary]=await Promise.all([
        customerWebsiteRewards(session.account.id),
        verifiedPersonalSummary(session,await dataStore().get(
          auth.DATA_KEY,{type:"json",consistency:"strong"}))
      ]);
      return respond(200,{saved:true,changed:saved.changed,
        websiteXp:summary.websiteXp,
        achievementState:rewards.achievementState});
    }
    if(action==="leaderboard-opt-in"||action==="leaderboard-withdraw"){
      const session=await lookupVerifiedSession(request,ledger,Date.now(),null,access.reader);
      if(!session)return respond(401,{error:"sign_in_required"});
      const store=consentStore();
      const existing=await store.getWithMetadata(nameConsents.KEY,{
        type:"json",consistency:"strong"
      });
      if(!existing?.data||!existing.etag)return respond(409,{error:"consent_setup_pending"});
      const alias=canonicalLegacyRef(session.account.id);
      const current=existing.data.records.find(r=>r.alias===alias);
      if(!current||current.ref!==session.account.ref)
        return respond(409,{error:"consent_account_not_ready"});
      const next=nameConsents.changeConsent(existing.data,{
        reference:session.account.ref,
        action:action==="leaderboard-opt-in"?"grant":"withdraw",
        method:"portal_email_code",
        evidenceRef:"verified-hq-session:"+
          auth.signature(process.env,"consent-proof",session.token).slice(0,30),
        confirm:body?.agree===true?"yes":"",
        correctedFirstName:typeof body?.firstName==="string"?
          body.firstName.trim():"",
      });
      const saved=await store.setJSON(nameConsents.KEY,next,{
        onlyIfMatch:existing.etag
      });
      if(saved?.modified!==true)
        return respond(409,{error:"consent_updated_elsewhere"});
      return respond(200,{saved:true,
        visible:action==="leaderboard-opt-in"});
    }
    return respond(400,{error:"unknown_action"});
  }catch(error){
    // Never log contact details, OTPs or complete API customer records.
    if(["consent_proof_required","first_name_needs_verification",
         "consent_reference_not_found"].includes(error?.message))
      return respond(422,{error:error.message});
    console.warn("Customer HQ request failed (no customer details logged)");
    return respond(503,{error:"customer_hq_temporarily_unavailable"});
  }
}
// Netlify's static route manifest requires a literal path here, not PATH.
export const config={path:"/api/customer-hq"};
