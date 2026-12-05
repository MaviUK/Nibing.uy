import {getStore} from "@netlify/blobs";
import reviews from "./lib/christmasYearReviewTokens.js";
import guard from "./lib/squeegeeProductionGuard.js";
// Only an unguessable campaign token can resolve a stored minimal review.
// Customer reference, email address, and invoice/invite links are not auth.
export default async function handler(request,context){
 const url=new URL(request.url);
 const live=guard.isVerifiedProductionScope({hostname:url.hostname,
   deployContext:context?.deploy?.context,siteId:context?.site?.id});
 const token=live?url.searchParams.get("token"):null;
 let store=null;
 if(/^[a-f0-9]{64}$/.test(token||"")){
  try{store=getStore({name:reviews.STORE,consistency:"strong"});}catch{}
 }
 const result=await reviews.serveReview({method:request.method,token,store});
 return new Response(result.isBase64Encoded?Buffer.from(result.body,"base64"):result.body,
  {status:result.statusCode,headers:result.headers});
}
export const config={path:"/api/christmas-year-review",method:["GET","HEAD"],
 rateLimit:{action:"rate_limit",aggregateBy:"ip",windowSize:60,windowLimit:120}};
