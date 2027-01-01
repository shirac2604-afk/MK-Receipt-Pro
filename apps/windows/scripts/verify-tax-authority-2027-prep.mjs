import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const contract=fs.readFileSync("packages/tax-open/src/TaxAuthorityApi2027.ts","utf8");
const client=fs.readFileSync("packages/tax-open/src/TaxAuthorityApi2027Client.ts","utf8");
const service=fs.readFileSync("packages/tax-open/src/TaxAuthority2027PreparationService.ts","utf8");
const migration=fs.readFileSync("packages/database/src/migrations/010_tax_authority_transmissions.ts","utf8");
const repository=fs.readFileSync("packages/database/src/repositories/TaxAuthorityTransmissionRepository.ts","utf8");
const oauth=fs.readFileSync("packages/tax-open/src/TaxAuthorityOAuth2027.ts","utf8");
const broker=fs.readFileSync("packages/tax-open/src/TaxAuthorityOAuthBroker2027Client.ts","utf8");
const secureStore=fs.readFileSync("apps/desktop/electron/main/TaxAuthorityOAuth2027SecureStore.ts","utf8");
const edgeEntrypoint=fs.readFileSync("../../supabase/functions/tax-authority-oauth-2027/index.ts","utf8");
const edgeBroker=fs.readFileSync("../../supabase/functions/tax-authority-oauth-2027/prototype.ts","utf8");

const requiredContractTokens=[
  'requiredFrom:"2027-01-01"',
  'environment==="production"',
  'TAX_AUTHORITY_API_2027_PRODUCTION_NOT_CONFIRMED',
  'TaxAuthorityFileStatus="Uploaded"|"Approved"|"Rejected"|""',
];
for(const token of requiredContractTokens){
  if(!contract.includes(token))throw new Error(`2027 contract guard missing: ${token}`);
}

for(const token of ["Authorization:`Bearer ${token}`","Content-Range","TAX_AUTHORITY_API_2027_SANDBOX_PDF_ONLY",'redirect:"manual"',"trustedStorageUrl","FINAL_CHUNK_HTTP_"]){
  if(!client.includes(token))throw new Error(`2027 HTTP client contract missing: ${token}`);
}

for(const token of ["prepare(input","refreshStatuses(files","status:\"Uploaded\"","status:\"Error\"","isTransmissionApproved","STATUS_IDENTIFIER_UNCONFIRMED"]){
  if(!service.includes(token))throw new Error(`2027 preparation orchestrator missing: ${token}`);
}

for(const token of ["buildTaxAuthorityAuthorizationUrl","PRODUCTION_NOT_CONFIRMED"]){
  if(!oauth.includes(token))throw new Error(`OAuth public client guard missing: ${token}`);
}
for(const forbidden of ["clientSecret","client_secret","TAX_AUTHORITY_CLIENT_SECRET"]){
  if(oauth.includes(forbidden)||broker.includes(forbidden))throw new Error(`Desktop OAuth code must not contain client secret handling: ${forbidden}`);
}
for(const token of ["safeStorage.encryptString","safeStorage.decryptString","0o600"]){
  if(!secureStore.includes(token))throw new Error(`Secure token store control missing: ${token}`);
}
for(const token of ["TAX_AUTHORITY_CLIENT_SECRET","exchange_code","refresh_token","AUTHENTICATION_REQUIRED"]){
  if(!edgeBroker.includes(token))throw new Error(`Server OAuth broker control missing: ${token}`);
}
if(/console\.(log|info|debug)\([^\n]*(access_token|refresh_token|client_secret)/i.test(edgeBroker)){
  throw new Error("Server OAuth broker must not log token or secret values");
}

const persistenceText=`${migration}\n${repository}`.toLowerCase();
for(const forbidden of ["access_token","refresh_token","sign_url","signurl","upload_url","uploadurl","bearer "]){
  if(persistenceText.includes(forbidden))throw new Error(`Sensitive transient credential/url must not be persisted: ${forbidden}`);
}

for(const required of ["file_unique_id","transmission_unique_id","status","uploaded_at","status_updated_at"]){
  if(!persistenceText.includes(required))throw new Error(`Transmission persistence field missing: ${required}`);
}

const rendererFiles=[
  "apps/desktop/renderer/src/App.tsx",
  "apps/desktop/renderer/src/main.tsx",
].filter(fs.existsSync);
for(const file of rendererFiles){
  const text=fs.readFileSync(file,"utf8");
  if(/TaxAuthority(Api)?2027|TaxAuthority2027PreparationService/.test(text))throw new Error(`2027 module must remain disconnected from current renderer: ${file}`);
}

// Exercise the actual closed entry point without Deno, upstream requests or secrets.
// The entrypoint is intentionally JS-compatible and must have no import.
if(/\bimport\s*(?:\(|["'{*])|\bfetch\s*\(|\bDeno\.env\b/.test(edgeEntrypoint)){
  throw new Error("Closed broker entrypoint must remain free of imports, network and runtime secrets");
}
let heldHandler;
vm.runInNewContext(edgeEntrypoint,{
  Deno:Object.freeze({serve:handler=>{if(heldHandler)throw new Error("Multiple broker handlers");heldHandler=handler;}}),
  Response,
  fetch:()=>{throw new Error("Held broker attempted a network call");},
},{timeout:1000});
assert.equal(typeof heldHandler,"function");
for(const method of ["POST","GET","OPTIONS"]){
  const request=new Request("https://example.invalid/tax-authority-oauth-2027",{
    method,headers:{"Authorization":"Bearer synthetic-test-token"},
    ...(method==="POST"?{body:JSON.stringify({action:"exchange_code",code:"synthetic-test-code"})}:{}),
  });
  const response=await heldHandler(request);
  const result=await response.json();
  assert.equal(response.status,method==="POST"?503:405);
  assert.equal(response.headers.get("cache-control"),"no-store");
  assert.equal(result.ok,false);
  assert.equal(result.error,method==="POST"?"TAX_AUTHORITY_2027_BROKER_ON_HOLD":"METHOD_NOT_ALLOWED");
  assert.equal("tokens" in result,false);
}
// A refresh request is equally blocked. No authorization code/token is consumed.
const refresh=await heldHandler(new Request("https://example.invalid/tax-authority-oauth-2027",{
  method:"POST",body:JSON.stringify({action:"refresh_token",refreshToken:"synthetic-test-refresh"}),
}));
assert.equal(refresh.status,503);
assert.equal((await refresh.json()).error,"TAX_AUTHORITY_2027_BROKER_ON_HOLD");

console.log("✓ Tax Authority 2027 preparation gates and unconditional broker HOLD passed");
