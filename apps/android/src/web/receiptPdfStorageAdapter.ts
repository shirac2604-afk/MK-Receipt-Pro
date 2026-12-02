import {supabase} from "../lib/supabase";
import {assertBusinessAccess} from "./writeModel";
import type {BrowserReceiptPdfStorage} from "./receiptPdfPersistence";

// Adapter is staged only; browser issuance remains disabled until test-business
// issuance, PDF retrieval, and Safari recovery have been exercised end to end.
export function browserReceiptPdfStorage(businessId:string):BrowserReceiptPdfStorage{
 const prefix=businessId+"/";
 return {
  async upload(key,bytes){
   await assertBusinessAccess(businessId);
   if(!key.startsWith(prefix))throw new Error("PDF_BUSINESS_SCOPE_MISMATCH");
   const copy=bytes.slice();
   const {error}=await supabase.storage.from("receipt-documents").upload(
    key,new Blob([copy.buffer as ArrayBuffer],{type:"application/pdf"}),
    {contentType:"application/pdf",upsert:false}
   );
   if(error)throw error;
  },
  async link(receiptId,key){
   await assertBusinessAccess(businessId);
   if(!key.startsWith(prefix))throw new Error("PDF_BUSINESS_SCOPE_MISMATCH");
   const {error}=await supabase.rpc("link_receipt_pdf_storage_key",{
    p_business_id:businessId,p_receipt_id:receiptId,p_pdf_storage_key:key
   });
   if(error)throw error;
  },
  async loadLinkedKey(receiptId){
   await assertBusinessAccess(businessId);
   const {data,error}=await supabase.from("receipts").select("pdf_storage_key")
    .eq("business_id",businessId).eq("id",receiptId).eq("status","active").maybeSingle();
   if(error||!data)throw new Error("RECEIPT_NOT_FOUND_OR_INACTIVE");
   return data.pdf_storage_key??null;
  }
 };
}
