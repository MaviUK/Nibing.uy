import {getStore} from "@netlify/blobs";
import tokens from "./lib/christmasStreakTokens.js";
// No customer lookup or data generation is performed by public requests.
// Missing, expired or unknown tokens render an identical thank-you image.
export default async function handler(request){
 const token=new URL(request.url).searchParams.get("token");
 let store=null;
 if(/^[a-f0-9]{64}$/.test(token||"")){
  try{store=getStore({name:tokens.STORE,consistency:"strong"});}catch{}
 }
 const result=await tokens.serveAward({method:request.method,token,store});
 return new Response(result.isBase64Encoded?Buffer.from(result.body,"base64"):result.body,
  {status:result.statusCode,headers:result.headers});
}
export const config={path:"/api/christmas-streak-card",method:["GET","HEAD"]};
