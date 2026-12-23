import {supabase} from "../lib/supabase";
import {assertTrustedSupabaseSignedUrl} from "../security/TrustedExternalUrl";
import {belongsToBusiness,selectReceiptPdfStorageKey} from "./accessPolicy";

export type WebBusiness={id:string;name:string;role:string};
export type WebReceipt={id:string;receipt_number:number;payment_date:string;client_name:string;description:string;amount_agorot:number;status:string;pdf_storage_key:string|null;cancellation_pdf_storage_key:string|null};
export type WebExpense={id:string;expense_date:string;supplier_name:string;category:string;amount_agorot:number;notes:string|null;updated_at:string;attachment_storage_key:string|null;attachment_original_name:string|null};
export type WebCustomer={id:string;display_name:string;phone:string|null;email:string|null};
export type BusinessSnapshot={receipts:WebReceipt[];expenses:WebExpense[];customers:WebCustomer[]};

async function allPages<T>(query:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:{message:string}|null}>):Promise<T[]>{
  const rows:T[]=[];
  const size=500;
  for(let from=0;from<100_000;from+=size){
    const {data,error}=await query(from,from+size-1);
    if(error)throw new Error("READ_FAILED");
    rows.push(...data??[]);
    if((data?.length??0)<size)return rows;
  }
  throw new Error("READ_LIMIT_EXCEEDED");
}

export async function listMyBusinesses():Promise<WebBusiness[]>{
  const {data:{user},error:userError}=await supabase.auth.getUser();
  if(userError||!user)throw new Error("SESSION_REQUIRED");
  const {data,error}=await supabase.from("business_members")
    .select("business_id,role,businesses(business_name)").eq("user_id",user.id);
  if(error)throw new Error("BUSINESS_ACCESS_FAILED");
  return (data??[]).map((row:any)=>({
    id:String(row.business_id),role:String(row.role),
    name:String(row.businesses?.business_name??row.businesses?.[0]?.business_name??"העסק שלי")
  }));
}

export async function readBusinessSnapshot(businessId:string):Promise<BusinessSnapshot>{
  // RLS is authoritative; the membership check also prevents stale browser
  // selection from requesting another business after permissions change.
  const businesses=await listMyBusinesses();
  if(!businesses.some(item=>item.id===businessId))throw new Error("BUSINESS_ACCESS_DENIED");
  const [receipts,expenses,customers]=await Promise.all([
    allPages<WebReceipt>((from,to)=>supabase.from("receipts")
      .select("id,receipt_number,payment_date,client_name,description,amount_agorot,status,pdf_storage_key,cancellation_pdf_storage_key")
      .eq("business_id",businessId).order("id").range(from,to)),
    allPages<WebExpense>((from,to)=>supabase.from("expenses")
      .select("id,expense_date,supplier_name,category,amount_agorot,notes,updated_at,attachment_storage_key,attachment_original_name")
      .eq("business_id",businessId).order("id").range(from,to)),
    allPages<WebCustomer>((from,to)=>supabase.from("customers")
      .select("id,display_name,phone,email")
      .eq("business_id",businessId).eq("is_archived",false).order("id").range(from,to))
  ]);
  return {receipts,expenses,customers};
}

export async function getExpenseAttachmentUrl(businessId:string,expense:WebExpense):Promise<string>{
  if(!(await listMyBusinesses()).some(item=>item.id===businessId))throw new Error("BUSINESS_ACCESS_DENIED");
  const key=expense.attachment_storage_key;
  if(!key||!belongsToBusiness(businessId,key))throw new Error("ATTACHMENT_NOT_AVAILABLE");
  const {data,error}=await supabase.storage.from("expense-attachments").createSignedUrl(key,300);
  if(error||!data?.signedUrl)throw new Error("ATTACHMENT_NOT_AVAILABLE");
  return assertTrustedSupabaseSignedUrl(data.signedUrl);
}

export async function getReceiptPdfUrl(businessId:string,receipt:WebReceipt):Promise<{url:string;kind:"original"|"cancellation"}>{
  if(!(await listMyBusinesses()).some(item=>item.id===businessId))throw new Error("BUSINESS_ACCESS_DENIED");
  const {key,kind}=selectReceiptPdfStorageKey(businessId,receipt);
  const {data,error}=await supabase.storage.from("receipt-documents").createSignedUrl(key,300);
  if(error||!data?.signedUrl)throw new Error("PDF_NOT_AVAILABLE");
  return {url:assertTrustedSupabaseSignedUrl(data.signedUrl),kind};
}
