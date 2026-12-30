import fs from "node:fs";
const read=(p)=>fs.readFileSync(p,"utf8");
const pkg=JSON.parse(read("package.json"));
const app=JSON.parse(read("app.json"));
const eas=JSON.parse(read("eas.json"));
const receipts=read("src/screens/ReceiptsScreen.tsx");
const receiptRepo=read("src/data/supabase/ReceiptRepository.ts");
const liveRepo=read("src/data/supabase/LiveDataRepository.ts");
// Historical SQL checks preserve regression evidence only; current DB ACLs are checked against canonical migrations.
const cancelArchive=read("../../docs/archive/legacy-sql/apps/android/cloud/sql/007_final_parity_cancel.sql.md");
const issueArchive=read("../../docs/archive/legacy-sql/apps/android/cloud/sql/004_receipt_issuance.sql.md");
const rpcAcl=read("../../supabase/migrations/20260818160000_revoke_anon_legacy_receipt_rpcs.sql");
const writeBoundary=read("../../supabase/migrations/20260823211133_security_phase10_receipt_write_boundary.sql");
const errors=read("src/services/ErrorFormatter.ts");
const nav=read("src/navigation/AppNavigator.tsx");
const pdfFlow=read("src/services/ReceiptDocumentWorkflow.ts");
const pdfSvc=read("src/services/ReceiptPdfService.ts");

const expo57=typeof pkg.dependencies.expo==="string"&&/^\^?57\./.test(pkg.dependencies.expo.replace(/^~/,""));
const productionContext=
  /^\d+\.\d+\.\d+$/.test(pkg.version)&&
  pkg.version===app.expo.version&&
  app.expo.android?.versionCode>=13&&
  expo57&&
  pkg.dependencies["react-native"]==="0.86.3";

const checks=[
 [productionContext,"production release version/context"],
 [expo57&&pkg.dependencies["react-native"]==="0.86.3","Expo 57 React Native compatibility"],
 [app.expo.android?.package==="il.mkreceiptpro.android","stable Android package id"],
 [eas.build?.["production-apk"]?.android?.buildType==="apk","standalone APK profile"],
 [eas.build?.production?.android?.buildType==="app-bundle","Play Store AAB profile"],
 [receipts.includes("issueLock=useRef(false)")&&receipts.includes("cancelLock=useRef(false)"),"double-action locks"],
 [receipts.includes("items.filter(Boolean)")&&receipts.includes("result.receipt?.id"),"undefined receipt guard"],
 [receiptRepo.includes('rpc("cancel_receipt_cloud"'),"shared cloud cancellation"],
 [cancelArchive.includes("where r.id = p_receipt_id")&&cancelArchive.includes("for update"),"historical cancellation alias/lock evidence (not live SQL)"],
 [issueArchive.includes("where r.id=p_reservation_id")||issueArchive.includes("where r.id = p_reservation_id"),"historical issuance alias evidence (not live SQL)"],
 [rpcAcl.includes("revoke execute on function public.cancel_receipt_cloud(uuid,uuid,text) from anon;")&&rpcAcl.includes("revoke execute on function public.issue_receipt_from_reservation(uuid,uuid,uuid,date,uuid,text,text,text,text,bigint,text,text) from anon;"),"canonical receipt RPC anonymous execute revocations"],
 [writeBoundary.includes("revoke insert, update, delete on table public.receipts from anon, authenticated;"),"canonical direct receipt write boundary"],
 [liveRepo.includes("attachment_storage_key")&&!liveRepo.includes("attachment_path"),"correct expense attachment schema"],
 [pdfFlow.includes("setPdfStorageKey")&&pdfSvc.includes("createSignedUrl"),"PDF cloud persistence/opening"],
 [errors.includes("אין חיבור פעיל לענן")&&errors.includes("בדוק את החיבור לאינטרנט"),"friendly offline/network errors"],
 [nav.includes("useSafeAreaInsets")&&nav.includes("paddingBottom:bottomSpace"),"safe bottom navigation"],
 [pkg.scripts["release:check"]?.includes("verify:production-regression-audit"),"release check uses regression audit"]
];
let ok=0;
for(const [pass,label] of checks){console.log(pass?"PASS":"FAIL",label);if(pass)ok++;}
console.log(`Android production regression audit: ${ok}/${checks.length}`);
if(ok!==checks.length)process.exit(1);
