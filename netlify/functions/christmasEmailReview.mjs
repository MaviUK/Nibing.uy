import {getStore} from "@netlify/blobs";
import guard from "./lib/squeegeeProductionGuard.js";
import names from "./lib/squeegeeLeaderboardNameConsent.js";
import campaign from "./lib/christmasBulkSummary.js";
import png from "./lib/christmasYearReviewPng.js";
const HEADERS={"Content-Type":"image/png","Cache-Control":"private, no-store, max-age=0",
 "Netlify-CDN-Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
 "X-Robots-Tag":"noindex, nofollow, noarchive","Referrer-Policy":"no-referrer"};
const response=(card,method="GET")=>new Response(method==="HEAD"?null:new Uint8Array(png.renderYearReview(card,{summaryOnly:true})),{status:200,headers:HEADERS});
export default async function handler(request,context){
 if(!["GET","HEAD"].includes(request.method))return new Response(null,{status:405,headers:{Allow:"GET, HEAD"}});
 const url=new URL(request.url);
 const key=url.searchParams.get("campaign"),ref=url.searchParams.get("ref");
 if(!guard.isVerifiedProductionScope({hostname:url.hostname,deployContext:context?.deploy?.context,siteId:context?.site?.id})||
    process.env.N64_PRODUCTION_LEADERBOARD_ENABLED!=="true"||
    process.env.N64_PRODUCTION_CUSTOMER_HQ_ENABLED!=="true"||
    !/^[a-f0-9]{64}$/.test(key||"")||!/^[A-Za-z0-9-]{1,30}$/.test(ref||""))return response(null,request.method);
 try{
  const store=getStore({name:campaign.STORE,consistency:"strong"});
  const record=await campaign.loadCampaign(store);
  if(!record)return response(null,request.method);
  const ledger=await getStore({name:names.STORE_NAME,consistency:"strong"}).get(names.KEY,{type:"json",consistency:"strong"});
  const card=campaign.lookupSummary(record,{key,ref,ledger});
  return response(card,request.method);
 }catch{return response(null,request.method);}
}
// A shared image proxy may serve multiple customers from one IP.
// Limit bulk abuse without relying on user-agent checks or cookies.
export const config={path:"/api/christmas-email-review",method:["GET","HEAD"],
 rateLimit:{action:"rate_limit",aggregateBy:"ip",windowSize:60,windowLimit:300}};
