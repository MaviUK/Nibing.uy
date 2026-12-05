import React, {useEffect,useMemo,useRef,useState} from "react";
import "../customer-hq.css";

const API="/api/customer-hq";
// Anonymous website achievements are saved on the same device until the
// customer signs in; never submit cookie XP totals or client booking claims.
const SCORE_COOKIE="nbg_arcade_score_v1";
function earnedWebsiteKeys(){
  try{
    if(typeof window.n64Score?.activityKeys==="function"){
      const keys=window.n64Score.activityKeys();
      if(Array.isArray(keys))return keys.slice(0,100);
    }
    const pair=document.cookie.split("; ").find(x=>x.startsWith(SCORE_COOKIE+"="));
    if(!pair)return [];
    const value=JSON.parse(decodeURIComponent(pair.slice(SCORE_COOKIE.length+1)));
    return [1,2].includes(value?.v) && Array.isArray(value.claimed)
      ?value.claimed.filter(x=>typeof x==="string").slice(0,100):[];
  }catch{return [];}
}
function earnedWebsiteEvents(){
  try{
    if(typeof window.n64Score?.activityEvents==="function"){
      const rows=window.n64Score.activityEvents();
      if(Array.isArray(rows))return rows.slice(-1500);
    }
    const saved=JSON.parse(localStorage.getItem("nbg_arcade_rewards_v2")||"null");
    if(Array.isArray(saved))return saved.slice(-1500);
    const pair=document.cookie.split("; ")
      .find(x=>x.startsWith(SCORE_COOKIE+"="));
    if(!pair)return [];
    const row=JSON.parse(decodeURIComponent(pair.slice(SCORE_COOKIE.length+1)));
    return Array.isArray(row?.periodic)?row.periodic:[];
  }catch{return [];}
}
async function syncWebsiteAchievements(){
  const claimed=earnedWebsiteKeys();
  const events=earnedWebsiteEvents();
  if(!claimed.length&&!events.length)return false;
  let changed=false;
  // API requests are deliberately small and server-side writes are
  // idempotent by action + UK day/month. No unverified booking claims.
  for(let i=0;i<Math.max(events.length,1);i+=25){
    const batch=events.slice(i,i+25).map(e=>({key:e.key,at:e.at}));
    const {response,data}=await action({
      action:"sync-website-xp",claimed:i===0?claimed:[],events:batch,
    });
    if(!response.ok)return changed;
    changed=changed||data.changed===true;
  }
  if(changed)window.dispatchEvent(new Event("n64:leaderboard-updated"));
  return changed;
}

function formatDate(value){
  const d=new Date(String(value||"")+"T12:00:00Z");
  return Number.isNaN(d.getTime())?String(value||""):
    d.toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"});
}
function number(value){return Number(value||0).toLocaleString("en-GB");}
async function action(body){
  const response=await fetch(API,{
    method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify(body),
  });
  const data=await response.json().catch(()=>({error:"service_unavailable"}));
  return {response,data};
}
function GamePanel({label,children,variant=""}){
  return <section className={"hq-panel "+variant}>
    {label&&<h2 className="hq-panel-label">{label}</h2>}
    {children}
  </section>;
}
function Score({label,value,sub,highlight=false}){
  return <div className={"hq-stat"+(highlight?" hq-stat-yellow":"")}>
    <span>{label}</span><strong>{value}</strong>{sub&&<small>{sub}</small>}
  </div>;
}
function PrivateChristmasReview(){
  const [unavailable,setUnavailable]=useState(false);
  useEffect(()=>{
    if(window.location.hash==="#christmas-review"){
      document.getElementById("christmas-review")?.scrollIntoView({block:"start"});
    }
  },[]);
  return <div id="christmas-review" style={{scrollMarginTop:"80px"}}>
    <GamePanel label="YOUR 2026 YEAR IN REVIEW">
      <p className="hq-small">Your full private review from the latest verified backup, including the bin and date of recorded missed visits. Figures may differ from the earlier Christmas mailing if the backup has since been updated.</p>
      {unavailable?<p role="status">Your private review is unavailable at the moment. Please try again after the next verified backup update.</p>:
        <img src={API+"?view=christmas-review"} alt="Your 2026 Year in Review, with completed cleans, missed bin dates and current streaks" style={{display:"block",width:"100%",maxWidth:"720px",height:"auto",margin:"0 auto"}} onError={()=>setUnavailable(true)}/>}
    </GamePanel>
  </div>;
}
export default function CustomerHQ({embedded=false}){
  const [loading,setLoading]=useState(true);
  const [ready,setReady]=useState(false);
  const [account,setAccount]=useState(null);
  const [permission,setPermission]=useState(null);
  const [email,setEmail]=useState("");
  const [code,setCode]=useState("");
  const [challenge,setChallenge]=useState(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [showCount,setShowCount]=useState(12);
  const [agree,setAgree]=useState(false);
  const [preferredFirstName,setPreferredFirstName]=useState("");
  const [tab,setTab]=useState("history");
  const verifiedSnapshotRef=useRef(null);
  const signedIn=Boolean(account);

  async function refresh(){
    const response=await fetch(API,{cache:"no-store",credentials:"same-origin"});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error("Couldn't retrieve Customer HQ right now.");
    setReady(data.ready===true);
    if(data.authenticated&&data.account){
      // The authenticated API is the source of truth. A retroactive
      // duplicate-award correction may legitimately lower XP; don't keep
      // an inflated earlier snapshot just because it was higher.
      const current=data.account;
      verifiedSnapshotRef.current=current;
      setAccount(current);
      setPermission(data.leaderboard||null);
      setPreferredFirstName(data.leaderboard?.displayedFirstName||
        current.firstName||"");
      setChallenge(null);setCode("");
      window.dispatchEvent(new CustomEvent("n64:account-score",{
        detail:{points:current.points,customerReference:current.customerReference,
          achievementState:current.achievementState},
      }));
    }else{
      verifiedSnapshotRef.current=null;
      setAccount(null);setPermission(null);
      window.dispatchEvent(new CustomEvent("n64:account-score",{
        detail:{points:null},
      }));
    }
    return data.authenticated===true && Boolean(data.account);
  }
  useEffect(()=>{
    let active=true;
    async function start(){
      try{
        const signedIn=await refresh();
        if(signedIn){
          const changed=await syncWebsiteAchievements().catch(()=>false);
          if(changed&&active)await refresh();
        }
      }
      catch{if(active)setError("Customer HQ is temporarily unavailable. Please try again.");}
      finally{if(active)setLoading(false);}
    }
    void start();
    return()=>{active=false;};
  },[]);
  // Rewards earned after login, while browsing the embedded leaderboard,
  // are merged automatically too. The server deduplicates each achievement.
  useEffect(()=>{
    if(!signedIn)return;
    let timer=null;
    const onScore=()=>{
      if(timer)window.clearTimeout(timer);
      timer=window.setTimeout(async()=>{
        try{
          if(await syncWebsiteAchievements())await refresh();
        }catch{ /* Keep offline achievements on this phone for next login. */ }
      },1200);
    };
    window.addEventListener("n64:score-updated",onScore);
    return()=>{
      if(timer)window.clearTimeout(timer);
      window.removeEventListener("n64:score-updated",onScore);
    };
  },[signedIn]);
  // HUD and profile share the SAME verified server score. Reconcile
  // corrections in either direction and reload the dated history.
  useEffect(()=>{
    if(!signedIn)return;
    let timer=null;
    const onVerified=(event)=>{
      const detail=event?.detail;
      const current=verifiedSnapshotRef.current;
      if(!current || !detail ||
         detail.customerReference!==current.customerReference ||
         !Number.isSafeInteger(detail.points) ||
         detail.points===current.points)return;
      // Net-XP changes must not erase previously earned website XP.
      const next={...current,points:detail.points};
      verifiedSnapshotRef.current=next;
      setAccount(next);
      if(timer)window.clearTimeout(timer);
      timer=window.setTimeout(()=>{
        timer=null;
        void refresh().catch(()=>{});
      },250);
    };
    window.addEventListener("n64:verified-total",onVerified);
    window.dispatchEvent(new Event("n64:request-verified-total"));
    return()=>{
      if(timer)window.clearTimeout(timer);
      window.removeEventListener("n64:verified-total",onVerified);
    };
  },[signedIn]);
  const allHistory=Array.isArray(account?.rewardsHistory)?
    account.rewardsHistory:Array.isArray(account?.history)?account.history:[];
  const recent=useMemo(()=>allHistory.slice(0,showCount),[allHistory,showCount]);
  async function sendCode(event){
    event.preventDefault();setBusy(true);setMessage("");setError("");
    try{
      const {response,data}=await action({action:"request-code",email});
      if(!response.ok)throw new Error(response.status===503?
        "Sign-in isn't available yet. Please try later.":
        "Please enter a valid email address.");
      setChallenge(data.challengeId);setCode("");
      setMessage("For privacy, this page always shows the code entry step. A code is emailed only when the address exactly matches one active Squeegee customer account. If no email arrives, use the registered Squeegee email rather than a different address used for a website booking.");
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  async function verify(event){
    event.preventDefault();setBusy(true);setError("");setMessage("");
    try{
      const {response}=await action({action:"verify-code",challengeId:challenge,code});
      if(!response.ok)throw new Error(response.status===401?
        "That code couldn't be verified. Check it or request a new code.":
        "We couldn't complete sign-in. Please try again.");
      const merged=await syncWebsiteAchievements().catch(()=>false);
      await refresh();
      setMessage(merged?
        "You're signed in. Your website XP has joined your cleaning rewards.":
        "You're securely signed in. Your rewards are shown together.");
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  async function logout(){
    setBusy(true);setError("");
    try{await action({action:"logout"});setChallenge(null);setCode("");
      verifiedSnapshotRef.current=null;
      setAccount(null);setPermission(null);setMessage("Signed out successfully.");
      window.dispatchEvent(new CustomEvent("n64:account-score",{
        detail:{points:null},
      }));
    }catch{setError("Could not sign out. Please close this tab.");}
    finally{setBusy(false);}
  }
  async function updatePermission(actionName){
    setBusy(true);setMessage("");setError("");
    try{
      const {response,data}=await action({
        action:actionName,agree:actionName==="leaderboard-opt-in"?agree:false,
        firstName:preferredFirstName,
      });
      if(!response.ok)throw new Error(data.error==="first_name_needs_verification"?
        "Please enter your correct first name.":
        "We couldn't save your choice. Please try again.");
      await refresh();setAgree(false);
      // Refresh the public board in the same home-page section instantly.
      window.dispatchEvent(new Event("n64:leaderboard-updated"));
      setMessage(actionName==="leaderboard-opt-in"?
        "Your permission has been recorded. Your first name and town can now appear on the leaderboard.":
        "Your public leaderboard entry has been removed. Your points are safe.");
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }

  // On the homepage the Squeegee login is already mounted above Customer HQ.
  // Stay on this page so the verified points session remains in place.
  // The standalone /customer-hq route falls back to the homepage anchor.
  const squeegeePortalHref=embedded?"#customer-portal-login":
    "/?ntl-drawer-state=hidden#customer-portal-login";
  const Container=embedded?"div":"main";
  return <Container className={"hq-page"+(embedded?" hq-embedded":"")}>
    <div className="hq-shell">
      {!embedded && <nav className="hq-topbar" aria-label="Customer HQ navigation">
        <a href="/" className="hq-back">← NI BIN GUY</a>
        <div className="hq-title-tag">N64 • CUSTOMER HQ</div>
        {signedIn&&<button className="hq-logout" disabled={busy}
          onClick={logout}>Sign out</button>}
      </nav>}
      {embedded && signedIn &&
        <div className="hq-embedded-session">
          <span>★ VERIFIED CUSTOMER</span>
          <button className="hq-logout" disabled={busy} onClick={logout}>SIGN OUT</button>
        </div>
      }
      <header className={"hq-hero"+(embedded?" hq-hero--embedded":"")}>
        {!embedded && <div className="hq-pixel-stars" aria-hidden="true">✦  ✦  ✦</div>}
        <div className="hq-level">LEVEL 07 / YOUR HOME BASE</div>
        {embedded ? <h2>MY CUSTOMER <span>HQ</span></h2> :
          <h1>CUSTOMER <span>HQ</span></h1>}
        <p>Your cleaning rewards, streaks and customer services — all in one place.</p>
      </header>
      {message&&<div className="hq-notice" role="status">{message}</div>}
      {error&&<div className="hq-error" role="alert">{error}</div>}

      {loading?<GamePanel><div className="hq-loading">LOADING CUSTOMER HQ…</div></GamePanel>:
      !ready?<GamePanel label="COMING ONLINE">
        <p>We're connecting your historical cleaning points to secure customer accounts. The Squeegee sign-in section is still available.</p>
        <a className="hq-button hq-primary" href={squeegeePortalHref}>GO TO SQUEEGEE LOGIN ↓</a>
      </GamePanel>:
      !signedIn?
        <div className="hq-login-grid">
          <GamePanel label={challenge?"STEP 02 • ENTER YOUR CODE":"STEP 01 • VERIFY YOUR ACCOUNT"}>
            <div className="hq-heading"><span className="hq-icon">✉</span>
              <h2>{challenge?"CHECK YOUR EMAIL":"SECURE CUSTOMER LOGIN"}</h2></div>
            <p className="hq-intro">Use the email address on your existing Squeegee account. You won't need to create a new cleaning account.</p>
            {challenge && <p className="hq-small">Email address entered: <strong>{email.trim()}</strong>. Check that this is the email currently registered in Squeegee. If it is different, select “Use another email or request a new code” below.</p>}
            {challenge?
              <form onSubmit={verify} className="hq-form">
                <label htmlFor="hq-code">8-digit sign-in code</label>
                <input id="hq-code" type="text" autoComplete="one-time-code"
                  inputMode="numeric" pattern="[0-9]{8}" maxLength={8}
                  value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,""))}
                  placeholder="00000000" required/>
                <button className="hq-button hq-primary" type="submit"
                  disabled={busy||code.length!==8}>{busy?"VERIFYING…":"UNLOCK MY POINTS →"}</button>
                <button className="hq-button hq-secondary" type="button"
                  onClick={()=>{setChallenge(null);setCode("");setMessage("");}}>
                  Use another email or request a new code
                </button>
              </form>:
              <form className="hq-form" onSubmit={sendCode}>
                <label htmlFor="hq-email">Email address</label>
                <input id="hq-email" type="email" autoComplete="email"
                  value={email} onChange={e=>setEmail(e.target.value)}
                  placeholder="you@example.com" required maxLength={250}/>
                <button className="hq-button hq-primary" type="submit"
                  disabled={busy}>{busy?"CHECKING ACCOUNT…":"EMAIL MY LOGIN CODE →"}</button>
              </form>
            }
            <p className="hq-small">For your security, we never open a private account just because someone tapped a name on the public leaderboard.</p>
          </GamePanel>
          <GamePanel label="ALREADY USE SQUEEGEE?">
            <h2 className="hq-panel-heading">YOUR EXISTING PORTAL IS STILL HERE</h2>
            <p>Need your Squeegee account or service information instead? Open the original Squeegee login.</p>
            <a className="hq-button hq-green" href={squeegeePortalHref}>
              GO TO SQUEEGEE LOGIN ↓
            </a>
            <p className="hq-small">Squeegee may ask you to sign in separately. We cannot share login sessions between the two systems.</p>
            <p className="hq-small">No email registered, or more than one customer on the same email? <a href="mailto:info@nibing.uy?subject=Customer%20HQ%20account%20help">Contact NI Bin Guy</a> for an account check.</p>
          </GamePanel>
        </div>:
        <>
          <section className="hq-welcome">
            <div><div className="hq-level">PLAYER PROFILE / VERIFIED CUSTOMER</div>
              <h2>WELCOME BACK{account.firstName?", "+account.firstName.toUpperCase():""}!</h2>
              <p>{account.town!=="Town unavailable"?account.town+" · ":""}
                 Account {account.customerReference}</p>
            </div>
            <span className="hq-profile-icon" aria-hidden="true">★</span>
          </section>
          {!embedded&&<PrivateChristmasReview key={account.customerReference}/>}
          <div className="hq-stats">
            <Score label="TOTAL REWARDS" value={number(account.points)+" XP"}
              highlight sub="Paid cleans + website XP minus overdue deductions"/>
            <Score label={account.streakModel==="per_job"?"TRACKED JOBS":"JOB STREAKS"}
              value={account.streakModel==="per_job"?number(account.jobs?.length||0):"UPDATE DUE"}
              sub={account.streakModel==="per_job"?
                "Each Squeegee job has an independent consecutive-clean streak":
                "Awaiting a fresh per-job Squeegee history import"}/>
            <Score label="NEXT CLEAN BONUS" value="BY JOB"
              sub={account.streakModel==="per_job"?
                "See the individual bonus for each job below":
                "Individual bonuses available after the corrected import"}/>
            <Score label="PAID BINS" value={number(account.paidCleans)}
              sub="Verified completed and paid individual bins"/>
          </div>
          <GamePanel label="YOUR XP EXPLAINED">
            <div className="hq-balance-line"><span>Cleaning streak rewards</span>
              <strong>{number(account.cleaningPoints)} XP</strong></div>
            <div className="hq-balance-line"><span>Website rewards (levels and bookings)</span>
              <strong>+{number(account.websiteXp)} XP</strong></div>
            {Number.isSafeInteger(account.overduePenaltyPoints)&&
              account.overduePenaltyPoints>0&&
              <div className="hq-balance-line"><span>Overdue job deductions</span>
                <strong>−{number(account.overduePenaltyPoints)} XP</strong></div>}
            <div className="hq-balance-line hq-total"><span>Total XP</span>
              <strong>{number(account.points)} XP</strong></div>
            <p className="hq-small">Each Squeegee job starts at 20 XP per paid bin and rises by 1 XP per consecutive completed visit on that job. A recorded skip resets only that job. A 35-day attendance gap resets only the next bonus. Separately, each unpaid job loses 1 XP per overdue day after a 28-day grace period: 1 point total on day 29, 2 total on day 30, 3 total on day 31. No compounding. A new Squeegee backup is needed to verify payments and refresh deductions.</p>
            {account.streakModel!=="per_job"&&
              <p className="hq-small" role="status"><strong>Score update pending:</strong> These historical totals were imported using the older customer-wide streak calculation. The owner must reimport a Squeegee backup before corrected per-job points are shown.</p>}
            <p className="hq-small">Source: Squeegee backup of {formatDate(account.historyAsOf)}. New payments and cleans are not automatically added until the next verified import.</p>
          </GamePanel>
          {account.streakModel==="per_job"&&Array.isArray(account.jobs)&&
            <GamePanel label="CONSECUTIVE CLEANS / PER SQUEEGEE JOB">
              {account.jobs.length?
                account.jobs.map(job=>
                  <div className="hq-balance-line" key={job.number}>
                    <span><strong>JOB {String(job.number).padStart(2,"0")} · {job.label}</strong>
                      <small style={{display:"block"}}>
                        Current streak: {number(job.currentStreak)} visits · Longest streak: {number(job.longestStreak)} visits · {number(job.paidCleans)} paid bins
                        {job.streakExpired?" · streak expired":""}
                      </small>
                    </span>
                    <strong>+{number(job.nextBonus)} XP / bin next</strong>
                  </div>
                ):
                <p>No recurring job history has been recorded for this customer yet.</p>}
              <p className="hq-small">Two jobs of the same bin colour remain separate. A skipped visit on one job never changes another job's streak.</p>
            </GamePanel>}
          <div className="hq-account-tabs" role="group" aria-label="Customer account sections">
            <button className={tab==="history"?"hq-selected":""}
              onClick={()=>setTab("history")}>POINTS HISTORY</button>
            <button className={tab==="leaderboard"?"hq-selected":""}
              onClick={()=>setTab("leaderboard")}>LEADERBOARD PRIVACY</button>
          </div>
          {tab==="history"?
            <GamePanel label="MY TOTAL REWARDS / DATE BY DATE">
              <div className="hq-history-head"><span>ACTIVITY</span><span>POINTS</span></div>
              {recent.length?recent.map((entry,i)=>
                <div className="hq-history-row" key={(entry.earnedAt||entry.date||"earlier")+"-"+entry.category+"-"+i}>
                  <div>
                    <strong>{entry.date?
                      (entry.dateKind==="recorded"?"Recorded on ":
                        entry.source==="website"?"Earned on ":"Cleaning on ")+
                      formatDate(entry.date):"Date unavailable"}</strong>
                    <small>{entry.source==="website"?
                      "★ WEBSITE · "+entry.label+(entry.note?" · "+entry.note:""):
                      entry.event==="paid_completed_clean"?
                        "♻ CLEANING · "+(entry.jobLabel?entry.jobLabel+" · ":"")+"Completed and paid"+(entry.quantity>1?" · "+entry.quantity+" bins":" · 1 bin")+" • job streak "+entry.streak:
                      entry.event==="recorded_skip"?
                        "♻ CLEANING · "+(entry.jobLabel?entry.jobLabel+" · ":"")+"Recorded skipped visit • this job's streak reset":
                        "♻ CLEANING · Completed • payment not yet verified"}</small>
                  </div>
                  <strong className={entry.points?"hq-earned":"hq-zero"}>
                    {entry.points?"+"+number(entry.points):"0"} XP
                  </strong>
                </div>
              ):<p>No earned points recorded on this account yet.</p>}
              {allHistory.length>showCount&&
                <button className="hq-button hq-secondary" type="button"
                  onClick={()=>setShowCount(n=>n+20)}>
                  SHOW MORE HISTORY ↓
                </button>}
              <p className="hq-small">Website levels can earn XP once per calendar month. Free Bin Clean, Customer Portal and Contact Us can earn XP daily; bin-day checking only earns XP once. Every confirmed website booking can earn XP. Older website rewards show a clearly labelled recorded-on date from the saved account, not an invented earning date. Squeegee cleaning history is based on the last verified import, not live invoices or payments.</p>
            </GamePanel>:
            <GamePanel label="CONTROL YOUR PUBLIC LEADERBOARD ENTRY">
              {permission?.ready?
                permission?.visible?
                  <><p><strong>You're included.</strong> Your first name, town and XP may appear on the public leaderboard.</p>
                    <button className="hq-button hq-secondary" type="button"
                      disabled={busy} onClick={()=>updatePermission("leaderboard-withdraw")}>
                      REMOVE ME FROM THE LEADERBOARD
                    </button><p className="hq-small">Removing your public entry will not reset your points or cleaning streak.</p>
                  </>:
                  <><p>You're currently <strong>not listed publicly</strong>. Your points will keep accumulating privately.</p>
                    <label className="hq-field-label" htmlFor="hq-firstname">First name to display</label>
                    <input className="hq-name-input" id="hq-firstname" maxLength={40}
                      value={preferredFirstName} onChange={e=>setPreferredFirstName(e.target.value)}/>
                    <label className="hq-consent-label">
                      <input type="checkbox" checked={agree}
                        onChange={e=>setAgree(e.target.checked)}/>
                      <span>I agree to NI Bin Guy displaying my first name, town and total XP on the public leaderboard. I understand that I can remove my entry whenever I wish, without losing my points.</span>
                    </label>
                    <button className="hq-button hq-primary" type="button"
                      disabled={busy||!agree||!preferredFirstName.trim()}
                      onClick={()=>updatePermission("leaderboard-opt-in")}>
                      JOIN THE LEADERBOARD →
                    </button></>:
                <p>The private permission register is being prepared. Your points remain available here, but nobody can display your name publicly without your agreement.</p>}
              <p className="hq-small">Your real Squeegee account number, surname and address are never published here.</p>
            </GamePanel>}
          <GamePanel label="REST OF YOUR ACCOUNT">
            <div className="hq-heading">
              <span className="hq-icon">♻</span>
              <h2>SQUEEGEE CUSTOMER PORTAL</h2>
            </div>
            <p>To see your existing services, account information, invoices or payment features offered by Squeegee, open its usual customer portal.</p>
            <a className="hq-button hq-green" href={squeegeePortalHref}>
              GO TO MY SQUEEGEE LOGIN ↓
            </a>
            <p className="hq-small">This is a separate login provided by Squeegee. No payments or Squeegee records are changed from this rewards dashboard.</p>
          </GamePanel>
        </>}
      {!embedded && <footer className="hq-footer"><a href="/">← BACK TO NI BIN GUY</a>
        <span>NI BIN GUY / CUSTOMER HQ · N64 PREVIEW</span></footer>}
    </div>
  </Container>;
}
