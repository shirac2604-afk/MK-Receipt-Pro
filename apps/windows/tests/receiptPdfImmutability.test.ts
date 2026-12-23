import {afterEach,describe,expect,it,vi} from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
vi.mock("electron",()=>({safeStorage:{}}));
import {SupabaseCloudService} from "../apps/desktop/electron/main/SupabaseCloudService";

const temporary:string[]=[];
afterEach(()=>{for(const dir of temporary.splice(0))fs.rmSync(dir,{recursive:true,force:true})});

function fixture(linked:string|null=null){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"receipt-pdf-guard-"));
 temporary.push(dir);
 const pdfPath=path.join(dir,"dummy.pdf");
 fs.writeFileSync(pdfPath,"%PDF-1.4\nsynthetic test document\n%%EOF");
 const upload=vi.fn(async()=>({error:null}));
 const rpc=vi.fn(async(_name:string,_args:{p_pdf_storage_key:string})=>({error:null as {message:string}|null}));
 const getReceiptById=vi.fn(async()=>({id:"receipt-1",receiptNumber:42,status:"active",originalPdfPath:linked}));
 const service=Object.create(SupabaseCloudService.prototype) as SupabaseCloudService;
 Object.assign(service,{status:{connected:true,businessId:"business-1"},assertCurrentDeviceActive:async()=>{},getReceiptById,client:{storage:{from:()=>({upload})},rpc}});
 return {service,pdfPath,upload,rpc,getReceiptById};
}

describe("original receipt PDF preservation on Windows",()=>{
 it("reuses an already linked PDF without reading or uploading a replacement",async()=>{
  const x=fixture("business-1/receipt-1/receipt-42.pdf");
  expect(await x.service.uploadReceiptPdf("receipt-1",42,x.pdfPath)).toBe("business-1/receipt-1/receipt-42.pdf");
  expect(x.upload).not.toHaveBeenCalled();
  expect(x.rpc).not.toHaveBeenCalled();
 });
 it("uploads a new unique key without upsert and links it once",async()=>{
  const x=fixture();
  const key=await x.service.uploadReceiptPdf("receipt-1",42,x.pdfPath);
  expect(key).toMatch(/^business-1\/receipt-1\/[0-9]+-receipt-42\.pdf$/);
  expect(x.upload).toHaveBeenCalledWith(key,expect.any(Buffer),{contentType:"application/pdf",upsert:false});
  expect(x.rpc).toHaveBeenCalledWith("link_receipt_pdf_storage_key",{p_business_id:"business-1",p_receipt_id:"receipt-1",p_pdf_storage_key:key});
 });
 it("recovers when the link RPC succeeds but its response is lost",async()=>{
  const x=fixture();
  let linked:string|null=null;
  x.getReceiptById.mockImplementation(async()=>({id:"receipt-1",receiptNumber:42,status:"active",originalPdfPath:linked}));
  x.rpc.mockImplementation(async(_name:string,args:{p_pdf_storage_key:string})=>{linked=args.p_pdf_storage_key;return {error:{message:"network timeout"}}});
  const key=await x.service.uploadReceiptPdf("receipt-1",42,x.pdfPath);
  expect(key).toBe(linked);
  expect(x.getReceiptById).toHaveBeenCalledTimes(2);
 });
 it("accepts a lost link response only when a fresh read confirms the same key",async()=>{
  const x=fixture();
  let calls=0;
  x.getReceiptById.mockImplementation(async()=>({id:"receipt-1",receiptNumber:42,status:"active",originalPdfPath:++calls===1?null:"business-1/receipt-1/linked.pdf"}));
  x.rpc.mockResolvedValue({error:{message:"network timeout"}});
  await expect(x.service.uploadReceiptPdf("receipt-1",42,x.pdfPath)).rejects.toThrow("CLOUD_RECEIPT_PDF_LINK_FAILED");
  expect(x.upload).toHaveBeenCalledTimes(1);
 });
 it("rejects a mismatched receipt number before uploading bytes",async()=>{
  const x=fixture();
  await expect(x.service.uploadReceiptPdf("receipt-1",43,x.pdfPath)).rejects.toThrow("CLOUD_RECEIPT_PDF_SCOPE_MISMATCH");
  expect(x.upload).not.toHaveBeenCalled();
 });
});
