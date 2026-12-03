import assert from "node:assert/strict";
import {test} from "node:test";
import {businessLogoLocation} from "../src/security/BusinessLogoScope.ts";

const business="a1383149-793c-4eab-a540-176c0549b79b";
const other="b1383149-793c-4eab-a540-176c0549b79b";

test("business logo resolves both Android and Windows private storage formats",()=>{
 assert.deepEqual(businessLogoLocation(business,`${business}/logo`),
  {bucket:"business-branding",key:`${business}/logo`});
 assert.deepEqual(businessLogoLocation(business,`${business}/branding/logo.jpg`),
  {bucket:"business-assets",key:`${business}/branding/logo.jpg`});
 assert.equal(businessLogoLocation(business,`${business}/branding/logo.webp`).bucket,"business-assets");
});

test("logo download cannot select another business or a traversed path",()=>{
 for(const key of [`${other}/logo`,`${other}/branding/logo.jpg`,`${business}/branding/../logo.jpg`,
  `${business}/branding/logo.svg`,`${business}/branding/logo.jpg/extra`])
  assert.throws(()=>businessLogoLocation(business,key),/INVALID_BUSINESS_LOGO_SCOPE/);
 assert.throws(()=>businessLogoLocation("invalid",`${business}/logo`),/INVALID_BUSINESS_LOGO_SCOPE/);
});
