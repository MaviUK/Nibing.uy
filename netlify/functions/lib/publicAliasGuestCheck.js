"use strict";
const {SITE_ID}=require("./squeegeeProductionGuard");

// The alternate public website domains do not admit private Customer HQ
// sessions. Only the plain XP-session probe may resolve as an anonymous
// visitor there; no cookies, customer data, API secrets or ledger are read.
const PUBLIC_XP_ALIASES=new Set([
  "nibinguy.co.uk","nibinguy.uk","nibinguy.com","nibinguy.info",
]);
function isAnonymousAliasScoreCheck(request,context){
  if(request?.method!=="GET" ||
     context?.site?.id!==SITE_ID ||
     context?.deploy?.context!=="production")return false;
  let url;
  try{url=new URL(request.url);}catch{return false;}
  return url.protocol==="https:" &&
    PUBLIC_XP_ALIASES.has(url.host) &&
    url.pathname==="/api/customer-hq" &&
    !url.search && !url.hash && !url.username && !url.password;
}
module.exports={isAnonymousAliasScoreCheck};
