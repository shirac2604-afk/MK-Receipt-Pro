import {supabase} from "../lib/supabase";
import type {PaymentMethod,Receipt} from "../domain/types";
import type {ReceiptBusinessProfile} from "../services/ReceiptPdfService";
import {getBusinessLogoDataUrl} from "../services/BusinessBrandingService";
import {validDate,validEmail,validPhone} from "../securityValidation";
import {assertBusinessAccess,parsePositiveAgorot} from "./writeModel";
import {registerBrowserDevice} from "./browserDevice";
import {createBrowserReceiptPdf} from "./receiptPdf";
import {saveBrowserReceiptPdf} from "./receiptPdfPersistence";
import {browserReceiptPdfStorage} from "./receiptPdfStorageAdapter";
import {BrowserReceiptIssueFlow,type PendingReceiptIssue,type ReceiptIssueStore} from "./receiptIssuanceFlow";

export type WebReceiptInput={clientName:string;clientPhone:string;clientEmail:string;description:string;amount:string;paymentDate:string;paymentMethod:PaymentMethod;referenceNumber:string;customerId?:string|null};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateWebReceiptInput(input:WebReceiptInput){
 const clientName=input.clientName.trim(),description=input.description.trim(),clientPhone=input.clientPhone.trim(),clientEmail=input.clientEmail.trim().toLowerCase(),referenceNumber=input.referenceNumber.trim();
 if(clientName.length<2||clientName.length>160||description.length<2||description.length>2000||
  !validPhone(clientPhone)||!validEmail(clientEmail)||!validDate(input.paymentDate)||
  referenceNumber.length>160||!(["cash","bank_transfer","bit","paybox"] as string[]).includes(input.paymentMethod)||
  (input.customerId!=null&&!UUID.test(input.customerId)))throw new Error("INVALID_RECEIPT_INPUT");
 return {clientName,clientPhone,clientEmail,description,referenceNumber,amountAgorot:parsePositiveAgorot(input.amount),paymentDate:input.paymentDate,paymentMethod:input.paymentMethod,customerId:input.customerId??null};
}

function mapReceipt(row:any):Receipt{
 if(!row||!UUID.test(row.id)||row.status!=="active"||!Number.isSafeInteger(Number(row.receipt_number)))throw new Error("INVALID_ISSUED_RECEIPT");
 return {id:row.id,receiptNumber:Number(row.receipt_number),issuedAt:row.issued_at,paymentDate:row.payment_date,clientName:row.client_name,clientPhone:row.client_phone,clientEmail:row.client_email,description:row.description,amountAgorot:Number(row.amount_agorot),paymentMethod:row.payment_method,status:row.status,referenceNumber:row.reference_number,originalPdfPath:row.pdf_storage_key};
}

async function pdfSafeLogo(dataUrl:string):Promise<string>{
 if(!dataUrl.startsWith("data:image/webp;base64,"))return dataUrl;
 // react-pdf embeds PNG/JPEG; convert a validated WebP logo before reserving
 // a number so a browser without WebP support cannot issue a PDF-less receipt.
 return new Promise((resolve,reject)=>{
  const image=new Image();
  image.onerror=()=>reject(new Error("BUSINESS_LOGO_PDF_UNAVAILABLE"));
  image.onload=()=>{
   try{
    if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth>4096||image.naturalHeight>4096)
     throw new Error("BUSINESS_LOGO_PDF_UNAVAILABLE");
    const canvas=document.createElement("canvas");canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
    const context=canvas.getContext("2d");if(!context)throw new Error("BUSINESS_LOGO_PDF_UNAVAILABLE");
    context.drawImage(image,0,0);
    const png=canvas.toDataURL("image/png");
    if(png.length>8*1024*1024)throw new Error("BUSINESS_LOGO_PDF_UNAVAILABLE");
    resolve(png);
   }catch{reject(new Error("BUSINESS_LOGO_PDF_UNAVAILABLE"))}
  };
  image.src=dataUrl;
 });
}

async function businessProfile(businessId:string):Promise<ReceiptBusinessProfile>{
 await assertBusinessAccess(businessId);
 const {data,error}=await supabase.from("businesses").select("business_name,owner_name,business_number,tax_status,phone,email,address,slogan,logo_storage_key")
  .eq("id",businessId).single();
 if(error||!data)throw new Error("RECEIPT_BUSINESS_PROFILE_UNAVAILABLE");
 const logoKey=data.logo_storage_key;
 if(logoKey&&logoKey!==`${businessId}/logo`)throw new Error("INVALID_BUSINESS_LOGO_SCOPE");
 const sourceLogo=logoKey?await getBusinessLogoDataUrl(logoKey):null;
 const logoDataUrl=sourceLogo?await pdfSafeLogo(sourceLogo):null;
 return {businessName:data.business_name,ownerName:data.owner_name,businessNumber:data.business_number,taxStatus:data.tax_status,
  phone:data.phone,email:data.email,address:data.address,slogan:data.slogan,logoDataUrl};
}

// The local marker is scoped to both the authenticated account and business;
// changing either cannot erase an unresolved issuance from another scope.
export function browserReceiptIssueStore(storage:Pick<Storage,"getItem"|"setItem"|"removeItem">,userId:string,businessId:string):ReceiptIssueStore{
 if(!UUID.test(userId)||!UUID.test(businessId))throw new Error("INVALID_RECEIPT_ISSUE_SCOPE");
 const key=`mk_web_receipt_issue_v1:${userId}:${businessId}`;
 return {
  read(){const raw=storage.getItem(key);if(!raw)return null;
   try{const value=JSON.parse(raw) as PendingReceiptIssue;
    if(!["reserving","reserved","issuing","issued"].includes(value.phase)||
      (value.reservationId!=null&&!UUID.test(value.reservationId))||
      (value.receiptId!=null&&!UUID.test(value.receiptId)))throw Error();
    return value;
   }catch{throw new Error("INVALID_PENDING_RECEIPT_ISSUE")}},
  write(value){storage.setItem(key,JSON.stringify(value))},
  clear(){storage.removeItem(key)}
 };
}

// Prepared for the test business. Do not expose issuance in the deployed UI
// until the PDF hardening migration and device/PDF recovery are verified there.
export function browserReceiptIssueFlow(userId:string,businessId:string,storage:Storage=localStorage){
 const store=browserReceiptIssueStore(storage,userId,businessId);
 let deviceId:string|null=null;
 const lookup=async(column:"id"|"reservation_id",id:string)=>{
  await assertBusinessAccess(businessId);
  const {data,error}=await supabase.from("receipts").select("*").eq("business_id",businessId).eq(column,id).maybeSingle();
  if(error)throw error;
  return data?mapReceipt(data):null;
 };
 return new BrowserReceiptIssueFlow<WebReceiptInput>(store,{
  async prepare(input){
   const clean=validateWebReceiptInput(input);
   const profile=await businessProfile(businessId);
   // Check fonts, business logo and PDF rendering before consuming a number.
   // This PDF stays in memory and is never uploaded as a numbered document.
   await createBrowserReceiptPdf({id:"preflight",receiptNumber:1,status:"active",
    issuedAt:new Date().toISOString(),paymentDate:clean.paymentDate,
    clientName:clean.clientName,clientPhone:clean.clientPhone,clientEmail:clean.clientEmail,
    description:clean.description,amountAgorot:clean.amountAgorot,
    paymentMethod:clean.paymentMethod,referenceNumber:clean.referenceNumber},profile);
   deviceId=await registerBrowserDevice(businessId);
  },
  newReservationId:()=>crypto.randomUUID(),
  async reserve(reservationId){
   deviceId=await registerBrowserDevice(businessId);
   const {data,error}=await supabase.rpc("reserve_browser_receipt_number",{p_business_id:businessId,p_device_id:deviceId,p_reservation_id:reservationId,p_ttl_minutes:15});
   if(error)throw error;
   const row=Array.isArray(data)?data[0]:data;
   if(!UUID.test(String(row?.reservation_id??"")))throw new Error("RECEIPT_RESERVATION_UNCERTAIN");
   return {reservationId:String(row.reservation_id)};
  },
  async issue(reservationId,input){
   const clean=validateWebReceiptInput(input);
   await assertBusinessAccess(businessId);
   if(!deviceId)throw new Error("DEVICE_NOT_REGISTERED");
   const {data,error}=await supabase.rpc("issue_receipt_from_reservation",{
    p_business_id:businessId,p_device_id:deviceId,p_reservation_id:reservationId,
    p_payment_date:clean.paymentDate,p_customer_id:clean.customerId,p_client_name:clean.clientName,
    p_client_phone:clean.clientPhone||null,p_client_email:clean.clientEmail||null,
    p_description:clean.description,p_amount_agorot:clean.amountAgorot,p_payment_method:clean.paymentMethod,
    p_reference_number:clean.referenceNumber||null
   });
   if(error)throw error;
   const result=Array.isArray(data)?data[0]:data;
   if(!UUID.test(String(result?.id??"")))throw new Error("RECEIPT_ISSUE_UNCERTAIN");
   const receipt=await lookup("id",result.id);
   if(!receipt)throw new Error("RECEIPT_ISSUE_UNCERTAIN");
   return receipt;
  },
  findByReservation:async id=>lookup("reservation_id",id),
  async findById(id){const result=await lookup("id",id);if(!result)throw new Error("RECEIPT_NOT_FOUND");return result},
  async savePdf(receipt){
   const profile=await businessProfile(businessId);
   return saveBrowserReceiptPdf({businessId,receipt,makePdf:()=>createBrowserReceiptPdf(receipt,profile),storage:browserReceiptPdfStorage(businessId)});
  }
 });
}
