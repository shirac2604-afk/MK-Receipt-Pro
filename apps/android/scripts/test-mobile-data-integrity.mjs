import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import vm from "node:vm";
import ts from "typescript";

// Exercise the real services against synthetic in-memory rows. Nothing connects
// to a Supabase project or writes a receipt, expense, or backup to user storage.
const business="a1383149-793c-4eab-a540-176c0549b79b";
const otherBusiness="b1383149-793c-4eab-a540-176c0549b79b";
const rows={};
const calls=[];
const writes=[];
const files=new Map();
let pickedUri=null;
let receiptReadFailure=false;
const fileSystem={
 documentDirectory:"memory://test/",
 EncodingType:{UTF8:"utf8"},
 async writeAsStringAsync(uri,content){files.set(uri,content)},
 async readAsStringAsync(uri){return files.get(uri)},
 async getInfoAsync(uri){return{exists:files.has(uri),size:files.get(uri)?.length??0}}
};
const supabase={from(table){
 const query={
  filters:[],sort:[],
  select(){
   if(this.write){
    writes.push({table,options:this.write.options,rows:this.write.chunk});
    const inserted=[];
    for(const candidate of this.write.chunk){
     const keys=this.write.options.onConflict.split(",");
     if((rows[table]??[]).some(row=>keys.every(key=>row[key]===candidate[key])))continue;
     rows[table]??=[];
     rows[table].push(candidate);
     inserted.push(candidate);
    }
    return Promise.resolve({data:inserted,error:null});
   }
   return this;
  },
  upsert(chunk,options){assert.notEqual(table,"receipts","numbered receipts must never be written by client restore");this.write={chunk,options};return this},
  eq(column,value){this.filters.push([column,value]);return this},
  in(column,values){this.filters.push([column,values,"in"]);return this},
  gte(column,value){this.filters.push([column,value,"gte"]);return this},
  lte(column,value){this.filters.push([column,value,"lte"]);return this},
  order(column){this.sort.push(column);return this},
  range(start,end){
   calls.push({table,filters:[...this.filters],sort:[...this.sort],start,end});
   if(table==="receipts"&&receiptReadFailure)return Promise.resolve({data:null,error:{message:"Synthetic read failure"}});
   let found=(rows[table]??[]).filter(row=>this.filters.every(([column,value,operator])=>
    operator==="gte"?row[column]>=value:operator==="lte"?row[column]<=value:operator==="in"?value.includes(row[column]):row[column]===value));
   for(const column of this.sort.slice().reverse())found=found.toSorted((a,b)=>String(a[column]).localeCompare(String(b[column])));
   return Promise.resolve({data:found.slice(start,end+1),error:null});
  },
  single(){
   const found=(rows[table]??[]).find(row=>this.filters.every(([column,value])=>row[column]===value));
   return Promise.resolve({data:found??null,error:found?null:{message:"not found"}});
  }
 };
 return query;
}};
function loadService(path,mocks){
 const source=readFileSync(new URL(path,import.meta.url),"utf8");
 const javascript=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const module={exports:{}};
 vm.runInNewContext(javascript,{module,exports:module.exports,require(name){
  if(Object.hasOwn(mocks,name))return mocks[name];
  throw new Error(`Unexpected dependency ${name}`);
 }});
 return module.exports;
}
const backup=loadService("../src/services/LocalBackupService.ts",{
 "expo-file-system/legacy":fileSystem,
 "expo-sharing":{isAvailableAsync:async()=>true,shareAsync:async()=>{}},
 "expo-document-picker":{getDocumentAsync:async()=>pickedUri?{canceled:false,assets:[{uri:pickedUri}]}:{canceled:true}},
 "../lib/supabase":{supabase}
});
const report=loadService("../src/services/BusinessReportService.ts",{
 "expo-file-system/legacy":fileSystem,
 "expo-sharing":{isAvailableAsync:async()=>true,shareAsync:async()=>{}},
 "../lib/supabase":{supabase}
});
function reset(){
 for(const key of Object.keys(rows))delete rows[key];
 calls.length=0;writes.length=0;files.clear();pickedUri=null;receiptReadFailure=false;
 rows.businesses=[{id:business,name:"Test business"}];
}
const receipt=(n,businessId=business)=>({
 id:`receipt-${String(n).padStart(5,"0")}`,business_id:businessId,
 receipt_number:n,payment_date:"2026-08-02",amount_agorot:12000,
 status:"active",client_name:"Dummy",description:"Dummy",payment_method:"cash"
});

test("backup paginates, excludes another business, and does not silently lose rows",async()=>{
 reset();
 rows.receipts=Array.from({length:1201},(_,i)=>receipt(i+1));
 rows.receipts.push(receipt(99999,otherBusiness));
 const result=await backup.createAndShareLocalBackup(business);
 const payload=JSON.parse(files.get(result.uri));
 assert.equal(result.recordCount,1202);
 assert.equal(payload.data.receipts.length,1201);
 assert(payload.data.receipts.every(row=>row.business_id===business));
 assert.equal(payload.notes.receiptPdfsIncluded,false);
 assert.equal(payload.notes.attachmentsIncluded,false);
 assert.deepEqual(calls.filter(call=>call.table==="receipts").map(call=>call.start),[0,500,1000]);
});

test("backup fails before writing if a table exceeds the restorable 10,000-row limit",async()=>{
 reset();
 rows.receipts=Array.from({length:10001},(_,i)=>receipt(i+1));
 await assert.rejects(backup.createAndShareLocalBackup(business),/LOCAL_BACKUP_TOO_LARGE/);
 assert.equal(files.size,0);
 assert.deepEqual(calls.filter(call=>call.table==="receipts").at(-1).start,10000);
});

test("group memberships export by composite key and restore only missing rows",async()=>{
 reset();
 const existing={business_id:business,group_id:"group-a",student_id:"student-a",joined_at:"2026-01-01"};
 const additional={business_id:business,group_id:"group-a",student_id:"student-b",joined_at:"2026-02-01"};
 rows.student_group_members=[existing];
 const exported=await backup.createAndShareLocalBackup(business);
 assert.equal(JSON.parse(files.get(exported.uri)).data.student_group_members.length,1);
 assert.deepEqual(calls.filter(call=>call.table==="student_group_members")[0].sort,["group_id","student_id"]);
 const payload={format:"MK_RECEIPT_MOBILE_BACKUP",formatVersion:1,createdAt:"2026-12-01T00:00:00Z",
  businessId:business,business:{id:business},data:{student_group_members:[{...existing,joined_at:"changed"},additional]}};
 pickedUri="memory://test/restore.json";
 files.set(pickedUri,JSON.stringify(payload));
 const result=await backup.restorePickedLocalBackup(business);
 assert.equal(result.restoredRecordCount,1);
 assert.equal(result.skippedRecordCount,1);
 assert.equal(rows.student_group_members.length,2);
 assert.equal(rows.student_group_members[0].joined_at,"2026-01-01");
 assert.equal(writes[0].options.onConflict,"group_id,student_id");
});

test("restore rejects another business before any write",async()=>{
 reset();
 pickedUri="memory://test/foreign.json";
 files.set(pickedUri,JSON.stringify({format:"MK_RECEIPT_MOBILE_BACKUP",formatVersion:1,
  businessId:otherBusiness,business:{id:otherBusiness},data:{student_group_members:[
   {business_id:otherBusiness,group_id:"group-a",student_id:"student-a"}
  ]}}));
 await assert.rejects(backup.restorePickedLocalBackup(business),/LOCAL_BACKUP_DIFFERENT_BUSINESS/);
 assert.equal(writes.length,0);
});

test("a foreign row in a later table rejects the whole restore before earlier writes",async()=>{
 reset();
 pickedUri="memory://test/mixed.json";
 files.set(pickedUri,JSON.stringify({format:"MK_RECEIPT_MOBILE_BACKUP",formatVersion:1,
  businessId:business,business:{id:business},data:{
   customers:[{id:"customer-1",business_id:business}],
   expenses:[{id:"expense-1",business_id:otherBusiness}]
  }}));
 await assert.rejects(backup.restorePickedLocalBackup(business),/LOCAL_BACKUP_TENANT_MISMATCH/);
 assert.equal(writes.length,0);
 assert.equal(rows.customers,undefined);
});

test("management report counts all pages, excludes cancelled income, and isolates businesses",async()=>{
 reset();
 rows.receipts=Array.from({length:1100},(_,i)=>receipt(i+1));
 rows.receipts[0].status="cancelled";
 rows.receipts.push(receipt(99999,otherBusiness));
 rows.expenses=[
  {id:"expense-1",business_id:business,expense_date:"2026-08-10",amount_agorot:3500,category:"Dummy",attachment_storage_key:null},
  {id:"expense-2",business_id:otherBusiness,expense_date:"2026-08-10",amount_agorot:90000,category:"Other",attachment_storage_key:"fake"}
 ];
 const summary=await report.getManagementReport(business,2026,3);
 assert.equal(summary.activeReceiptCount,1099);
 assert.equal(summary.cancelledReceiptCount,1);
 assert.equal(summary.incomeAgorot,1099*12000);
 assert.equal(summary.expensesAgorot,3500);
 assert.equal(summary.missingExpenseAttachmentCount,1);
 assert.equal(summary.months[7].incomeAgorot,1099*12000);
 assert.deepEqual(calls.filter(call=>call.table==="receipts").map(call=>call.start),[0,500,1000]);
 assert(calls.every(call=>call.filters.some(([column,value])=>column==="business_id"&&value===business)));
});

test("two-month CSV totals remain distinct from a tax advance and exclude foreign rows",async()=>{
 reset();
 rows.receipts=[receipt(1),{...receipt(2),amount_agorot:51000},receipt(3,otherBusiness)];
 rows.expenses=[{id:"expense-1",business_id:business,expense_date:"2026-07-10",amount_agorot:1000,category:"Dummy",supplier_name:"Dummy",payment_method:"cash"}];
 const result=await report.createAndShareYearlyReport(business,2026,3);
 assert.equal(result.incomeAgorot,63000);
 assert.equal(result.expensesAgorot,1000);
 assert.equal(result.netAgorot,62000);
 assert(files.get(result.csvUri).includes("630.00")===false); // individual rows, never an invented advance
 assert.equal(files.get(result.csvUri).split("\n").length,4);
});


test("export and restore round trip adds missing non-receipt records, never writes numbered receipts",async()=>{
 reset();
 rows.customers=[{id:"customer-a",business_id:business,display_name:"Existing"},{id:"customer-b",business_id:business,display_name:"Restore me"}];
 rows.expenses=[{id:"expense-a",business_id:business,amount_agorot:3000}];
 rows.receipts=[receipt(1),receipt(2),receipt(99,otherBusiness)];
 const result=await backup.createAndShareLocalBackup(business);
 pickedUri=result.uri;
 rows.customers=[{...rows.customers[0],display_name:"Current — keep this"}];
 rows.expenses=[];
 rows.receipts[0].description="Current receipt — keep this";
 const restored=await backup.restorePickedLocalBackup(business);
 assert.equal(restored.restoredRecordCount,2);
 assert.equal(restored.skippedRecordCount,3);
 assert.equal(rows.customers[0].display_name,"Current — keep this");
 assert.equal(rows.customers[1].display_name,"Restore me");
 assert.equal(rows.expenses[0].amount_agorot,3000);
 assert.equal(rows.receipts[0].description,"Current receipt — keep this");
 assert(writes.every(write=>write.table!=="receipts"));
 assert(!restored.tables.includes("receipts"));
 const again=await backup.restorePickedLocalBackup(business);
 assert.equal(again.restoredRecordCount,0);
 assert.equal(again.skippedRecordCount,5);
});

test("any missing numbered receipt aborts before adding other backup records",async()=>{
 reset();
 rows.receipts=[receipt(1),receipt(2,otherBusiness)];
 pickedUri="memory://test/missing-receipt.json";
 files.set(pickedUri,JSON.stringify({format:"MK_RECEIPT_MOBILE_BACKUP",formatVersion:1,
  businessId:business,business:{id:business},data:{
   customers:[{id:"customer-a",business_id:business}],
   receipts:[receipt(1),receipt(2)]
  }}));
 await assert.rejects(backup.restorePickedLocalBackup(business),/LOCAL_BACKUP_RECEIPTS_MISSING/);
 assert.equal(writes.length,0);
 assert.equal(rows.customers,undefined);
});

test("receipt inventory is verified in bounded batches before any restore write",async()=>{
 reset();
 rows.receipts=Array.from({length:201},(_,i)=>receipt(i+1));
 const payload={format:"MK_RECEIPT_MOBILE_BACKUP",formatVersion:1,createdAt:"2026-12-29T00:00:00Z",
  businessId:business,business:{id:business},data:{receipts:rows.receipts.map(row=>({...row})),customers:[{id:"customer-a",business_id:business}]}};
 pickedUri="memory://test/receipt-inventory.json";
 files.set(pickedUri,JSON.stringify(payload));
 const result=await backup.restorePickedLocalBackup(business);
 assert.equal(result.skippedRecordCount,201);
 assert.equal(result.restoredRecordCount,1);
 assert.deepEqual(calls.filter(call=>call.table==="receipts").map(call=>call.filters.find(filter=>filter[2]==="in")[1].length),[100,100,1]);
 assert(writes.every(write=>write.table!=="receipts"));
});

test("duplicate receipt inventory aborts before any write",async()=>{
 reset();
 rows.receipts=[receipt(1)];
 pickedUri="memory://test/duplicate-receipt.json";
 files.set(pickedUri,JSON.stringify({format:"MK_RECEIPT_MOBILE_BACKUP",formatVersion:1,businessId:business,business:{id:business},data:{receipts:[receipt(1),receipt(1)]}}));
 await assert.rejects(backup.restorePickedLocalBackup(business),/LOCAL_BACKUP_DUPLICATE_RECEIPT/);
 assert.equal(writes.length,0);
});


test("receipt inventory read failure aborts before any restore write",async()=>{
 reset();
 rows.receipts=[receipt(1)];
 receiptReadFailure=true;
 pickedUri="memory://test/receipt-read-error.json";
 files.set(pickedUri,JSON.stringify({format:"MK_RECEIPT_MOBILE_BACKUP",formatVersion:1,businessId:business,business:{id:business},data:{receipts:[receipt(1)],customers:[{id:"customer-a",business_id:business}]}}));
 await assert.rejects(backup.restorePickedLocalBackup(business),/LOCAL_BACKUP_RECEIPT_CHECK_FAILED/);
 assert.equal(writes.length,0);
});
