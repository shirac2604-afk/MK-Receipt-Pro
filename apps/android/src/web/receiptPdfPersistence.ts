import type {Receipt} from "../domain/types";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_PDF_BYTES=8*1024*1024;

export function assertBrowserReceiptPdf(bytes:Uint8Array){
 if(bytes.length<1000||bytes.length>MAX_PDF_BYTES||
  new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-"||
  !new TextDecoder().decode(bytes.slice(-1024)).includes("%%EOF"))throw new Error("INVALID_RECEIPT_PDF_BYTES");
}

export interface BrowserReceiptPdfStorage{
 upload(key:string,bytes:Uint8Array):Promise<void>;
 link(receiptId:string,key:string):Promise<void>;
 loadLinkedKey(receiptId:string):Promise<string|null>;
}

// Starts only after a receipt exists. Never delete an uploaded object after an
// ambiguous link response: the server may have committed that link.
export async function saveBrowserReceiptPdf(input:{
 businessId:string;receipt:Receipt;makePdf:()=>Promise<Uint8Array>;
 storage:BrowserReceiptPdfStorage;now?:()=>number;
}){
 const {businessId,receipt,makePdf,storage,now=Date.now}=input;
 if(!UUID.test(businessId)||!UUID.test(receipt.id)||receipt.status!=="active"||
  !Number.isSafeInteger(receipt.receiptNumber)||receipt.receiptNumber<=0)
  throw new Error("INVALID_RECEIPT_PDF_SCOPE");
 const prefix=businessId+"/"+receipt.id+"/";
 const allowed=new RegExp("^"+prefix+"(?:[0-9]+-)?receipt-"+receipt.receiptNumber+"\\.pdf$");
 if(receipt.originalPdfPath){
  if(!allowed.test(receipt.originalPdfPath))throw new Error("INVALID_EXISTING_RECEIPT_PDF_KEY");
  return receipt.originalPdfPath;
 }
 // A lost response to an earlier request must not trigger another upload.
 const previous=await storage.loadLinkedKey(receipt.id);
 if(previous){
  if(!allowed.test(previous))throw new Error("INVALID_EXISTING_RECEIPT_PDF_KEY");
  return previous;
 }
 const bytes=await makePdf();
 assertBrowserReceiptPdf(bytes);
 const timestamp=now();
 if(!Number.isSafeInteger(timestamp)||timestamp<=0)throw new Error("INVALID_RECEIPT_PDF_TIMESTAMP");
 const key=prefix+timestamp+"-receipt-"+receipt.receiptNumber+".pdf";
 await storage.upload(key,bytes);
 try{await storage.link(receipt.id,key)}
 catch{throw new Error("PDF_LINK_UNCERTAIN_RECHECK_RECEIPT")}
 const linked=await storage.loadLinkedKey(receipt.id);
 if(linked!==key)throw new Error("PDF_LINK_UNCERTAIN_RECHECK_RECEIPT");
 return key;
}
