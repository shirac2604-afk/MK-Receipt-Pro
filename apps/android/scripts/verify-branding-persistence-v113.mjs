import fs from "node:fs";
const repo=fs.readFileSync("src/data/supabase/BusinessRepository.ts","utf8");
const dashboard=fs.readFileSync("src/screens/DashboardScreen.tsx","utf8");
const receipts=fs.readFileSync("src/services/ReceiptPdfService.ts","utf8");
const checks=[
 [repo.includes("getCachedBusinessLogoDataUrl(data.logo_storage_key,businessId)"),"offline logo fallback is scoped to the selected business and logo key"],
 [repo.includes("if(data.logo_storage_key)")&&repo.includes("getBusinessLogoDataUrl(data.logo_storage_key,businessId)"),"saved cloud logo remains preferred and scoped to the selected business"],
 [dashboard.includes("profile.logoDataUrl")&&receipts.includes("business.logoDataUrl"),"dashboard and receipt rendering use the persistent business profile logo"]
];
let passed=0;for(const [ok,label] of checks){console.log(ok?"PASS":"FAIL",label);if(ok)passed++;}
console.log(`Branding persistence: ${passed}/${checks.length}`);if(passed!==checks.length)process.exit(1);
