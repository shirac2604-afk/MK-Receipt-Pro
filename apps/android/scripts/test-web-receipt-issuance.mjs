import assert from "node:assert/strict";
import {test} from "node:test";
import {BrowserReceiptIssueFlow} from "../src/web/receiptIssuanceFlow.ts";

const receipt={id:"b1383149-793c-4eab-a540-176c0549b79b",receiptNumber:1001,status:"active"};
const reservationId="c1383149-793c-4eab-a540-176c0549b79b";
function fixture(){
 let pending=null,created=null,issued=0,reserved=0,pdf=0;
 const store={read(){return pending},write(v){pending={...v}},clear(){pending=null}};
 const operations={async prepare(){},newReservationId:()=>reservationId,async reserve(id){assert.equal(id,reservationId);reserved++;return {reservationId:id}},
  async issue(){issued++;created=receipt;return receipt},
  async findByReservation(){return created},async findById(){return created},
  async savePdf(){pdf++;return "linked.pdf"}};
 return {store,operations,flow:new BrowserReceiptIssueFlow(store,operations),counts:()=>({reserved,issued,pdf})};
}

test("success stores a single numbered receipt and linked PDF",async()=>{
 const f=fixture();
 assert.equal((await f.flow.start({customer:"dummy"})).pdfKey,"linked.pdf");
 assert.deepEqual(f.counts(),{reserved:1,issued:1,pdf:1});
 assert.equal(f.store.read(),null);
});

test("invalid input and device preparation failure cannot consume a receipt number",async()=>{
 const f=fixture();f.operations.prepare=async()=>{throw Error("INVALID_RECEIPT_INPUT")};
 await assert.rejects(f.flow.start({}),/INVALID_RECEIPT_INPUT/);
 assert.deepEqual(f.counts(),{reserved:0,issued:0,pdf:0});
 assert.equal(f.store.read(),null);
});

test("lost allocator response retries the same UUID, never allocates a different number",async()=>{
 const f=fixture();const original=f.operations.reserve;f.operations.reserve=async id=>{assert.equal(id,reservationId);throw Error("network lost")};
 await assert.rejects(f.flow.start({}),/network lost/);
 assert.equal(f.store.read().phase,"reserving");
 const reloaded=new BrowserReceiptIssueFlow(f.store,f.operations);
 await assert.rejects(reloaded.start({}),/RECEIPT_ISSUE_REQUIRES_RECOVERY/);
 f.operations.reserve=original;
 await assert.rejects(reloaded.recover(),/RECEIPT_RESERVATION_READY_REENTER_DETAILS/);
 assert.equal(f.store.read().phase,"reserved");
 assert.equal((await reloaded.resume({customer:"dummy"})).receipt.id,receipt.id);
 assert.equal(f.store.read(),null);
 assert.deepEqual(f.counts(),{reserved:2,issued:1,pdf:1});
});

test("lost issuance response queries reservation; retry never issues again",async()=>{
 const f=fixture();f.operations.issue=async()=>{f.operations.issueCalls=(f.operations.issueCalls??0)+1;throw Error("response lost")};
 await assert.rejects(f.flow.start({}),/RECEIPT_ISSUE_UNCERTAIN/);
 assert.equal(f.store.read().phase,"issuing");
 f.operations.findByReservation=async()=>receipt;
 const reloaded=new BrowserReceiptIssueFlow(f.store,f.operations);
 const result=await reloaded.recover();
 assert.equal(result.receipt.id,receipt.id);
 assert.equal(f.operations.issueCalls,1);
 assert.equal(f.store.read(),null);
});

test("PDF upload failure keeps issued receipt and retries PDF without another reservation",async()=>{
 const f=fixture();f.operations.savePdf=async()=>{throw Error("storage unavailable")};
 await assert.rejects(f.flow.start({}),/storage unavailable/);
 assert.deepEqual(f.store.read(),{phase:"issued",reservationId,receiptId:receipt.id});
 f.operations.findById=async()=>receipt;
 f.operations.savePdf=async()=>"linked.pdf";
 assert.equal((await new BrowserReceiptIssueFlow(f.store,f.operations).recover()).pdfKey,"linked.pdf");
 assert.deepEqual(f.counts(),{reserved:1,issued:1,pdf:0});
 assert.equal(f.store.read(),null);
});

test("double click while first request pending cannot start another allocation",async()=>{
 const f=fixture();let release;
 f.operations.reserve=()=>new Promise(resolve=>{release=()=>resolve({reservationId})});
 const first=f.flow.start({});
 await assert.rejects(f.flow.start({}),/RECEIPT_ISSUE_IN_PROGRESS/);
 release();await first;
 assert.equal(f.counts().issued,1);
});
