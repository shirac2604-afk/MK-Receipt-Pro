import assert from "node:assert/strict";
import {test} from "node:test";
import {assertBrowserReceiptPdf,saveBrowserReceiptPdf} from "../src/web/receiptPdfPersistence.ts";

const businessId="a1383149-793c-4eab-a540-176c0549b79b";
const receipt={id:"b1383149-793c-4eab-a540-176c0549b79b",receiptNumber:27,status:"active",originalPdfPath:null};
const bytes=new TextEncoder().encode("%PDF-1.7\n"+"x".repeat(1010)+"\n%%EOF");

test("upload and server link must both be verified before reporting PDF success",async()=>{
 let linked=null,uploads=0;
 const storage={async upload(key,actual){uploads++;assert.equal(key,businessId+"/"+receipt.id+"/1000-receipt-27.pdf");assert.equal(actual,bytes)},
  async link(id,key){assert.equal(id,receipt.id);linked=key},async loadLinkedKey(){return linked}};
 const input={businessId,receipt,makePdf:async()=>bytes,storage,now:()=>1000};
 assert.equal(await saveBrowserReceiptPdf(input),linked);
 assert.equal(await saveBrowserReceiptPdf(input),linked);
 assert.equal(uploads,1);
});
test("upload failure and uncertain link never report success",async()=>{
 let calls=0;
 const storage={async upload(){throw new Error("network unavailable")},async link(){calls++},async loadLinkedKey(){return null}};
 const input={businessId,receipt,makePdf:async()=>bytes,storage,now:()=>1000};
 await assert.rejects(saveBrowserReceiptPdf(input),/network unavailable/);
 assert.equal(calls,0);
 storage.upload=async()=>{}; storage.link=async()=>{throw new Error("response lost")};
 await assert.rejects(saveBrowserReceiptPdf(input),/PDF_LINK_UNCERTAIN_RECHECK_RECEIPT/);
 storage.link=async()=>{};
 await assert.rejects(saveBrowserReceiptPdf(input),/PDF_LINK_UNCERTAIN_RECHECK_RECEIPT/);
});
test("invalid PDF bytes and another business storage path are blocked",async()=>{
 assert.throws(()=>assertBrowserReceiptPdf(new TextEncoder().encode("<html>"+"x".repeat(1010)+"%%EOF")),/INVALID_RECEIPT_PDF_BYTES/);
 const storage={async upload(){throw new Error("unexpected upload")},async link(){},async loadLinkedKey(){return null}};
 await assert.rejects(saveBrowserReceiptPdf({businessId:"other",receipt,makePdf:async()=>bytes,storage}),/INVALID_RECEIPT_PDF_SCOPE/);
 await assert.rejects(saveBrowserReceiptPdf({businessId,receipt:{...receipt,originalPdfPath:"other/r.pdf"},makePdf:async()=>bytes,storage}),/INVALID_EXISTING_RECEIPT_PDF_KEY/);
 await assert.rejects(saveBrowserReceiptPdf({businessId,receipt:{...receipt,originalPdfPath:businessId+"/"+receipt.id+"/../other.pdf"},makePdf:async()=>bytes,storage}),/INVALID_EXISTING_RECEIPT_PDF_KEY/);
});
