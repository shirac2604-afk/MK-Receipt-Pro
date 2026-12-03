import assert from "node:assert/strict";
import {test} from "node:test";
import {resolve} from "node:path";
import {createBrowserReceiptPdf} from "../src/web/receiptPdf.ts";

const fonts={
 regular:resolve("public/fonts/rubik-hebrew-400-normal.woff"),
 bold:resolve("public/fonts/rubik-hebrew-700-normal.woff")
};
const business={businessName:"עסק לדוגמה",ownerName:"בדיקה",businessNumber:"123456789",taxStatus:"עוסק פטור",phone:null,email:null,address:null,slogan:null};
const receipt={id:"test",receiptNumber:27,paymentDate:"2026-12-02",issuedAt:"2026-12-02T10:00:00Z",clientName:"לקוח לדוגמה",description:"שיעור עברית",amountAgorot:12000,paymentMethod:"bit",status:"active",referenceNumber:"ABC-27"};

test("a dummy Hebrew receipt generates actual PDF bytes without issuing a numbered receipt",async()=>{
 const bytes=await createBrowserReceiptPdf(receipt,business,fonts);
 assert.equal(new TextDecoder().decode(bytes.slice(0,5)),"%PDF-");
 assert.ok(bytes.length>2500);
 assert.ok(new TextDecoder().decode(bytes.slice(-1024)).includes("%%EOF"));
});

test("PDF renderer rejects cancelled receipts and invalid amounts before generating bytes",async()=>{
 await assert.rejects(createBrowserReceiptPdf({...receipt,status:"cancelled"},business,fonts),/INVALID_RECEIPT_PDF_INPUT/);
 await assert.rejects(createBrowserReceiptPdf({...receipt,amountAgorot:0},business,fonts),/INVALID_RECEIPT_PDF_INPUT/);
});

test("dummy business logo is embedded in the same PDF without an external URL",async()=>{
 const logo="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDT8AAAAASUVORK5CYII=";
 const bytes=await createBrowserReceiptPdf(receipt,{...business,logoDataUrl:logo},fonts);
 assert.equal(new TextDecoder().decode(bytes.slice(0,5)),"%PDF-");
 assert.ok(bytes.length>2500);
 await assert.rejects(createBrowserReceiptPdf(receipt,{...business,logoDataUrl:"https://example.invalid/logo.png"},fonts),/INVALID_BUSINESS_LOGO_DATA/);
});

test("long dummy description spans pages without rejecting the numbered PDF",async()=>{
 const bytes=await createBrowserReceiptPdf({...receipt,description:"תיאור שיעור לדוגמה עם פרטים נוספים. ".repeat(50)},business,fonts);
 const pageObjects=new TextDecoder("latin1").decode(bytes).match(/\/Type\s*\/Page\b/g)??[];
 assert.ok(pageObjects.length>=2);
});
