import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import vm from "node:vm";
import ts from "typescript";

// Use the actual service code with memory-only adapters; never access a
// customer's receipt, attachment, device, or live storage bucket.
function loadService(path,mocks){
 const source=readFileSync(new URL(path,import.meta.url),"utf8");
 const javascript=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const module={exports:{}};
 vm.runInNewContext(javascript,{module,exports:module.exports,URL,require(name){
  if(Object.hasOwn(mocks,name))return mocks[name];
  throw new Error(`Unexpected dependency ${name}`);
 }});
 return module.exports;
}
const business="a1383149-793c-4eab-a540-176c0549b79b";
const expense="00000000-0000-4000-8000-000000000001";
const signedUrl="https://noimclnzzuxcszdotmby.supabase.co/storage/v1/object/sign/receipt-documents/dummy.pdf?token=test";
const opened=[],uploads=[],requested=[];
let url=signedUrl,canOpen=true;
const supabase={storage:{from(bucket){
 return{
  async createSignedUrl(key,ttl){requested.push({bucket,key,ttl});return{data:{signedUrl:url},error:null}},
  async upload(key,buffer,options){uploads.push({bucket,key,buffer,options});return{error:null}}
 };
}}};
const trusted=loadService("../src/security/TrustedExternalUrl.ts",{});
const workflow=loadService("../src/services/ReceiptDocumentWorkflow.ts",{
 "react-native":{Linking:{
  async canOpenURL(value){return canOpen&&value===signedUrl},
  async openURL(value){opened.push(value)}
 }},
 "../data/supabase/BusinessRepository":{},
 "../data/supabase/ReceiptRepository":{},
 "./ReceiptPdfService":{signedReceiptPdfUrl:async(key)=>{requested.push({key});return url}},
 "./ErrorFormatter":{formatUnknownError:error=>error instanceof Error?error.message:String(error)},
 "../security/TrustedExternalUrl":trusted
});
const decode=base64=>{
 const bytes=Buffer.from(base64,"base64");
 return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
};
const safePdf=loadService("../src/security/SafePdf.ts",{});
const safeImage=loadService("../src/security/SafeImage.ts",{"base64-arraybuffer":{decode}});
const attachment=loadService("../src/services/ExpenseAttachmentService.ts",{
 "expo-image-picker":{},
 "expo-document-picker":{},
 "expo-file-system/legacy":{},
 "base64-arraybuffer":{decode},
 "../lib/supabase":{supabase},
 "../security/SafeImage":safeImage,
 "../security/SafePdf":safePdf
});
const pdf=Buffer.from("%PDF-1.4\nsynthetic document\n%%EOF");

test("existing receipt opens only a trusted signed PDF URL",async()=>{
 requested.length=0;opened.length=0;url=signedUrl;canOpen=true;
 const stages=[];
 await workflow.openStoredReceiptPdf(`${business}/dummy/receipt-42.pdf`,stage=>stages.push(stage));
 assert.deepEqual(stages,["opening_pdf"]);
 assert.deepEqual(opened,[signedUrl]);
 assert.equal(requested[0].key,`${business}/dummy/receipt-42.pdf`);
 url="https://example.net/storage/v1/object/sign/receipt-documents/dummy.pdf";
 await assert.rejects(workflow.openStoredReceiptPdf("fake"),/PDF_OPEN_FAILED/);
 assert.equal(opened.length,1);
});

test("a PDF expense attachment uploads only validated bytes in the business path",async()=>{
 uploads.length=0;
 const result=await attachment.uploadExpenseAttachment(business,expense,{
  base64:pdf.toString("base64"),mimeType:"application/pdf",originalName:"dummy.pdf"
 });
 assert.match(result.storageKey,new RegExp(`^${business}/${expense}/[0-9]+-[a-z0-9]+[.]pdf$`));
 assert.equal(result.originalName,"dummy.pdf");
 assert.equal(uploads.length,1);
 assert.equal(uploads[0].bucket,"expense-attachments");
 assert.equal(uploads[0].options.upsert,false);
 assert.deepEqual(Buffer.from(uploads[0].buffer),pdf);
});

test("a spoofed PDF cannot be uploaded even when its filename and MIME look valid",async()=>{
 uploads.length=0;
 await assert.rejects(attachment.uploadExpenseAttachment(business,expense,{
  base64:Buffer.from("not a PDF").toString("base64"),
  mimeType:"application/pdf",originalName:"dummy.pdf"
 }),/ATTACHMENT_CONTENT_INVALID/);
 assert.equal(uploads.length,0);
});
