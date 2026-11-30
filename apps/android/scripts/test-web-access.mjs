import assert from "node:assert/strict";
import {test} from "node:test";
import {belongsToBusiness,calculateYearSummary} from "../src/web/accessPolicy.ts";
import {annualReport,csvCell,periodReport} from "../src/web/reports.ts";
import {validateDecodedImage} from "../src/security/SafeImage.ts";
import {BACKUP_TABLES,inspectBackupJson,makeBackup} from "../src/web/backupFormat.ts";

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
