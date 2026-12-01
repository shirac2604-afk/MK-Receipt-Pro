import assert from "node:assert/strict";
import {test} from "node:test";
import {belongsToBusiness,calculateYearSummary,selectReceiptPdfStorageKey} from "../src/web/accessPolicy.ts";
import {annualReport,csvCell,managementSummary,periodReport} from "../src/web/reports.ts";
import {validateDecodedImage} from "../src/security/SafeImage.ts";
import {validateDecodedPdf,MAX_EXPENSE_ATTACHMENT_BYTES} from "../src/security/SafePdf.ts";

test("PDF attachments require a bounded PDF header and EOF marker",()=>{
 const valid=new TextEncoder().encode("%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF\n");
 assert.equal(validateDecodedPdf(valid.buffer),valid.buffer);
 assert.throws(()=>validateDecodedPdf(new TextEncoder().encode("<html>%%EOF</html>").buffer),/ATTACHMENT_CONTENT_INVALID/);
 assert.throws(()=>validateDecodedPdf(new TextEncoder().encode("%PDF-1.7\nmissing trailer").buffer),/ATTACHMENT_CONTENT_INVALID/);
 assert.throws(()=>validateDecodedPdf(new Uint8Array(MAX_EXPENSE_ATTACHMENT_BYTES+1).buffer),/ATTACHMENT_TOO_LARGE/);
});
import {BACKUP_TABLES,inspectBackupJson,makeBackup} from "../src/web/backupFormat.ts";
import {buildLessonCalendarIcs} from "../src/web/calendarIcs.ts";
import {assertWebAttendance,normalizeLessonDetails} from "../src/web/lessonDetails.ts";
import {filterReceiptHistory,receiptHistoryTotals,receiptYears} from "../src/web/receiptHistory.ts";
import {browserDeviceKey,webDeviceStorageKey} from "../src/web/browserDeviceIdentity.ts";

test("browser device keys stay separate by account and business and cannot silently rotate",()=>{
 const userA="11111111-1111-4111-8111-111111111111";
 const userB="22222222-2222-4222-8222-222222222222";
 const businessA="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
 const businessB="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
 const keys=["33333333-3333-4333-8333-333333333333","44444444-4444-4444-8444-444444444444","55555555-5555-4555-8555-555555555555"];
 const data=new Map();
 const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
 const generate=()=>keys.shift()??"INVALID";
 const first=browserDeviceKey(storage,userA,businessA,generate);
 assert.equal(browserDeviceKey(storage,userA,businessA,generate),first);
 assert.notEqual(browserDeviceKey(storage,userB,businessA,generate),first);
 assert.notEqual(browserDeviceKey(storage,userA,businessB,generate),first);
 assert.throws(()=>webDeviceStorageKey("../../other-account",businessA),/INVALID_DEVICE_SCOPE/);
 data.set(webDeviceStorageKey(userA,businessA),"not-a-device-key");
 assert.throws(()=>browserDeviceKey(storage,userA,businessA,generate),/INVALID_STORED_DEVICE_KEY/);
 assert.equal(data.get(webDeviceStorageKey(userA,businessA)),"not-a-device-key");
});

test("cancelled receipts with no cancellation document can still show their original PDF safely",()=>{
 const businessId="a1383149-793c-4eab-a540-176c0549b79b";
 const original=`${businessId}/receipt-1/receipt-42.pdf`;
 const cancellation=`${businessId}/receipt-1/cancellation-42.pdf`;
 assert.deepEqual(selectReceiptPdfStorageKey(businessId,{status:"cancelled",pdf_storage_key:original,cancellation_pdf_storage_key:null}),{key:original,kind:"original"});
 assert.deepEqual(selectReceiptPdfStorageKey(businessId,{status:"cancelled",pdf_storage_key:original,cancellation_pdf_storage_key:cancellation}),{key:cancellation,kind:"cancellation"});
 assert.throws(()=>selectReceiptPdfStorageKey(businessId,{status:"cancelled",pdf_storage_key:"another-business/receipt.pdf",cancellation_pdf_storage_key:null}),/PDF_NOT_AVAILABLE/);
 assert.throws(()=>selectReceiptPdfStorageKey(businessId,{status:"active",pdf_storage_key:null,cancellation_pdf_storage_key:cancellation}),/PDF_NOT_AVAILABLE/);
});

test("receipt history filters years and cancelled documents without counting them as revenue",()=>{
 const rows=[
  {id:"one",receipt_number:4,payment_date:"2026-07-03",client_name:"נועה",description:"שיעור",amount_agorot:12000,status:"active"},
  {id:"two",receipt_number:5,payment_date:"2026-07-04",client_name:"נועה",description:"בוטלה",amount_agorot:14000,status:"cancelled"},
  {id:"three",receipt_number:3,payment_date:"2025-11-04",client_name:"ליה",description:"שיעור",amount_agorot:28000,status:"active"}
 ];
 assert.deepEqual(receiptYears(rows),[2026,2025]);
 const result=filterReceiptHistory(rows," נועה ",2026,"all");
 assert.deepEqual(result.map(row=>row.id),["two","one"]);
 assert.deepEqual(receiptHistoryTotals(result),{activeCount:1,cancelledCount:1,activeAmountAgorot:12000});
 assert.deepEqual(filterReceiptHistory(rows,"",2026,"cancelled").map(row=>row.id),["two"]);
 assert.equal(rows[0].id,"one");
});

test("a receipt PDF cannot be opened from another business or a traversed path",()=>{
  const businessId="a1383149-793c-4eab-a540-176c0549b79b";
  assert.equal(belongsToBusiness(businessId,`${businessId}/r1/receipt.pdf`),true);
  assert.equal(belongsToBusiness(businessId,"different-business/r1/receipt.pdf"),false);
  assert.equal(belongsToBusiness(businessId,`${businessId}/../different-business/r1.pdf`),false);
  assert.equal(belongsToBusiness(businessId,null),false);
});

test("the yearly summary excludes cancelled receipts and other years without subtracting expenses from turnover",()=>{
  const result=calculateYearSummary([
    {payment_date:"2026-07-10",status:"active",amount_agorot:12000},
    {payment_date:"2026-07-11",status:"cancelled",amount_agorot:14000},
    {payment_date:"2025-07-11",status:"active",amount_agorot:28000}
  ],[{expense_date:"2026-07-11",amount_agorot:5000},{expense_date:"2025-07-11",amount_agorot:4000}],2026);
  assert.deepEqual(result,{income:12000,spending:5000,balance:7000,receiptCount:1});
});

test("downloads keep turnover separate from expenses and exclude cancelled receipts",()=>{
 const data={receipts:[
  {receipt_number:1,payment_date:"2026-07-02",client_name:"A",description:"one",amount_agorot:12000,status:"active"},
  {receipt_number:2,payment_date:"2026-08-02",client_name:"B",description:"cancelled",amount_agorot:14000,status:"cancelled"},
  {receipt_number:3,payment_date:"2026-09-02",client_name:"C",description:"later",amount_agorot:28000,status:"active"}
 ],expenses:[{expense_date:"2026-07-01",supplier_name:"X",category:"supplies",amount_agorot:5000}],customers:[]};
 const annual=annualReport(data,2026),period=periodReport(data,2026,4);
 assert.equal(annual.turnover,40000);
 assert.equal(period.turnover,12000);
 assert.match(period.csv,/120\.00/);
 assert.doesNotMatch(period.csv,/140\.00|280\.00/);
 assert.match(annual.expenses,/50\.00/);
 assert.doesNotMatch(annual.receipts,/cancelled/);
});

test("management report matches Android monthly, category and missing-document totals without changing tax turnover",()=>{
 const data={receipts:[
  {payment_date:"2026-07-01",amount_agorot:12000,status:"active"},
  {payment_date:"2026-07-02",amount_agorot:14000,status:"cancelled"},
  {payment_date:"2026-08-01",amount_agorot:28000,status:"active"},
  {payment_date:"2025-07-01",amount_agorot:24000,status:"active"}
 ],expenses:[
  {expense_date:"2026-07-03",amount_agorot:5000,category:"ציוד",attachment_storage_key:null},
  {expense_date:"2026-08-03",amount_agorot:3000,category:"ציוד",attachment_storage_key:"business/file"},
  {expense_date:"2025-08-03",amount_agorot:9000,category:"שכירות",attachment_storage_key:null}
 ],customers:[]};
 const result=managementSummary(data,2026);
 assert.deepEqual([result.incomeAgorot,result.expensesAgorot,result.netAgorot,result.activeReceiptCount,result.cancelledReceiptCount,result.expenseCount,result.missingExpenseAttachmentCount],[40000,8000,32000,2,1,2,1]);
 assert.deepEqual(result.months.slice(6,8).map(({incomeAgorot,expensesAgorot,activeReceiptCount})=>[incomeAgorot,expensesAgorot,activeReceiptCount]),[[12000,5000,1],[28000,3000,1]]);
 assert.deepEqual(result.expensesByCategory,[{category:"ציוד",amountAgorot:8000}]);
 assert.equal(annualReport(data,2026).turnover,result.incomeAgorot);
});

test("spreadsheet injection is escaped before user content is exported",()=>{
 for(const unsafe of ["=1+1","+SUM(1,2)","@cmd","\t=1+1"," \r=1+1","-2"]){
  assert.equal(csvCell(unsafe).startsWith('"\''),true,unsafe);
 }
 assert.equal(csvCell('a"b'),'"a""b"');
});

test("expense images reject mismatched bytes and oversized uploads before reaching storage",()=>{
  const validPng=new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
  assert.equal(validateDecodedImage(validPng.buffer,"image/png",9*1024*1024).byteLength,8);
  assert.throws(()=>validateDecodedImage(validPng.buffer,"image/jpeg",9*1024*1024),/IMAGE_CONTENT_MISMATCH/);
  assert.throws(()=>validateDecodedImage(validPng.buffer,"image/png",7),/IMAGE_TOO_LARGE/);
  assert.throws(()=>validateDecodedImage(validPng.buffer,"image/svg+xml",9*1024*1024),/UNSUPPORTED_IMAGE_TYPE/);
});

test("a business backup can be inspected without importing and rejects tenant-mixed rows",()=>{
 const businessId="47d9f695-22ac-44de-8b50-85550e9bf318";
 const data=Object.fromEntries(BACKUP_TABLES.map(table=>[table,[]]));
 data.customers=[{id:"c1",business_id:businessId,display_name:"Test"}];
 const backup=makeBackup(businessId,"Business",data,"2026-11-30T12:00:00.000Z");
 assert.equal(backup.notes.receiptPdfsIncluded,false);
 assert.equal(backup.notes.attachmentsIncluded,false);
 assert.deepEqual(inspectBackupJson(JSON.stringify(backup),businessId),{recordCount:1,createdAt:backup.createdAt,attachmentsIncluded:false});
 assert.throws(()=>inspectBackupJson(JSON.stringify(backup),"different-business"),/DIFFERENT_BUSINESS/);
 backup.data.customers.push({id:"c2",business_id:"different-business"});
 assert.throws(()=>inspectBackupJson(JSON.stringify(backup),businessId),/BACKUP_TENANT_MISMATCH/);
});

test("calendar export deduplicates group lessons, protects student names by default and escapes injected lines",()=>{
 const business="e0f04ecf-820a-4ffc-bf09-4bb0043e8486",lesson="ee671183-d890-4be6-89bb-1d1f496b04ca";
 const base={lessonId:lesson,participantId:"b830f3a4-929e-4c39-a4f2-8c58676b2b05",studentName:"תלמיד א",title:"עברית,\nBEGIN:VTODO",startsAt:"2026-12-01T14:00:00Z",endsAt:"2026-12-01T15:00:00Z",kind:"group",attendance:"scheduled"};
 const group=[base,{...base,participantId:"7f3e35bb-c5b0-432f-92f2-5fe9218f564c",studentName:"תלמיד ב"}];
 const {content,count}=buildLessonCalendarIcs(business,group,new Date("2026-11-30T12:00:00Z"));
 assert.equal(count,1);
 assert.equal((content.match(/BEGIN:VEVENT/g)||[]).length,1);
 assert.match(content,/DTSTART:20261201T140000Z/);
 assert.match(content,/TRIGGER:-PT1H/);
 assert.doesNotMatch(content,/תלמיד א|תלמיד ב|VTODO/);
 const named=buildLessonCalendarIcs(business,[{...base,kind:"individual"}],new Date("2026-11-30T12:00:00Z"),true).content;
 assert.match(named.replaceAll("\r\n ",""),/SUMMARY:עברית\\,\\nBEGIN:VTODO · תלמיד א/);
 for(const line of named.split("\r\n").filter(Boolean))assert.ok(Buffer.byteLength(line,"utf8")<=75);
});

test("lesson edit accepts native attendance values and rejects invalid states or oversized notes",()=>{
 for(const status of ["scheduled","attended","absent","cancelled","late_cancelled"])assert.doesNotThrow(()=>assertWebAttendance(status));
 for(const status of ["paid","refunded","unknown",""])assert.throws(()=>assertWebAttendance(status),/INVALID_ATTENDANCE/);
 assert.deepEqual(normalizeLessonDetails("  סיכום  ","  שיעורי בית  "),{summary:"סיכום",homework:"שיעורי בית"});
 assert.throws(()=>normalizeLessonDetails("a".repeat(2001),""),/LESSON_NOTES_TOO_LONG/);
 assert.throws(()=>normalizeLessonDetails("","b".repeat(2001)),/LESSON_NOTES_TOO_LONG/);
});
