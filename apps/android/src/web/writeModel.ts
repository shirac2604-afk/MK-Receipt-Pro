import {supabase} from "../lib/supabase";
import {validDate,validEmail,validPhone} from "../securityValidation";
import {validateDecodedImage} from "../security/SafeImage";
import {MAX_EXPENSE_ATTACHMENT_BYTES,validateDecodedPdf} from "../security/SafePdf";
import {listMyBusinesses} from "./readModel";
import {assertWebAttendance} from "./lessonDetails";

// Browser writes use the user's Supabase session and the same business RLS as native apps.
// Check fresh membership before each operation; RLS is still the final authority.
export async function assertBusinessAccess(businessId:string){
  if(!businessId||(await listMyBusinesses()).every(b=>b.id!==businessId))throw new Error("BUSINESS_ACCESS_DENIED");
}

export function parsePositiveAgorot(value:string){
  if(!/^\d{1,10}(?:[.,]\d{1,2})?$/.test(value.trim()))throw new Error("INVALID_AMOUNT");
  const agorot=Math.round(Number(value.replace(",","."))*100);
  if(!Number.isSafeInteger(agorot)||agorot<=0||agorot>100_000_000)throw new Error("INVALID_AMOUNT");
  return agorot;
}
export function parseNonnegativeAgorot(value:string){
 if(value.trim()==="0"||/^0[.,]0{1,2}$/.test(value.trim()))return 0;
 return parsePositiveAgorot(value);
}

function customerFields(input:{name:string;phone:string;email:string}){
  const name=input.name.trim(),phone=input.phone.trim(),email=input.email.trim().toLowerCase();
  if(name.length<2||name.length>160||!validPhone(phone)||!validEmail(email))throw new Error("INVALID_INPUT");
  return {display_name:name,phone:phone||null,email:email||null};
}

export async function addWebCustomer(businessId:string,input:{name:string;phone:string;email:string}){
  const fields=customerFields(input);
  await assertBusinessAccess(businessId);
  const {error}=await supabase.from("customers").insert({business_id:businessId,...fields});
  if(error)throw new Error("SAVE_FAILED");
}

export async function editWebCustomer(businessId:string,id:string,input:{name:string;phone:string;email:string}){
  const fields=customerFields(input);
  await assertBusinessAccess(businessId);
  const {data,error}=await supabase.from("customers")
    .update({...fields,updated_at:new Date().toISOString()})
    .eq("business_id",businessId).eq("id",id).eq("is_archived",false).select("id").maybeSingle();
  if(error||!data)throw new Error("SAVE_FAILED");
}

export async function archiveWebCustomer(businessId:string,id:string){
  await assertBusinessAccess(businessId);
  // Archive only. Existing receipts and their original customer names remain untouched.
  const {data,error}=await supabase.from("customers")
    .update({is_archived:true,updated_at:new Date().toISOString()})
    .eq("business_id",businessId).eq("id",id).eq("is_archived",false).select("id").maybeSingle();
  if(error||!data)throw new Error("SAVE_FAILED");
}

export async function addWebExpense(businessId:string,input:{date:string;supplier:string;amount:string;category:string;notes:string}){
  const supplier=input.supplier.trim(),category=input.category.trim(),notes=input.notes.trim();
  if(!validDate(input.date)||supplier.length<1||supplier.length>160||category.length<1||category.length>80||notes.length>2000)throw new Error("INVALID_INPUT");
  const amount=parsePositiveAgorot(input.amount);
  await assertBusinessAccess(businessId);
  const {error}=await supabase.from("expenses").insert({business_id:businessId,expense_date:input.date,supplier_name:supplier,amount_agorot:amount,category,notes:notes||null});
  if(error)throw new Error("SAVE_FAILED");
}

export async function editWebExpense(businessId:string,expense:{id:string;updated_at:string},input:{date:string;supplier:string;amount:string;category:string;notes:string}){
  const supplier=input.supplier.trim(),category=input.category.trim(),notes=input.notes.trim();
  if(!validDate(input.date)||supplier.length<1||supplier.length>160||category.length<1||category.length>80||notes.length>2000)throw new Error("INVALID_INPUT");
  const amount=parsePositiveAgorot(input.amount);
  await assertBusinessAccess(businessId);
  // Compare the version shown in the editor and update only editable fields.
  // This leaves an existing attachment and its Storage object untouched.
  const {data,error}=await supabase.from("expenses")
    .update({expense_date:input.date,supplier_name:supplier,amount_agorot:amount,category,notes:notes||null,updated_at:new Date().toISOString()})
    .eq("business_id",businessId).eq("id",expense.id).eq("updated_at",expense.updated_at).select("id").maybeSingle();
  if(error)throw new Error("SAVE_FAILED");
  if(!data)throw new Error("EXPENSE_CHANGED");
}

export async function attachWebExpenseFile(businessId:string,expenseId:string,file:File){
  if(file.name.length>180||!file.name)throw new Error("ATTACHMENT_INVALID");
  if(file.size<=0||file.size>MAX_EXPENSE_ATTACHMENT_BYTES)throw new Error("ATTACHMENT_TOO_LARGE");
  const pdf=file.type==="application/pdf"||(!file.type&&/\.pdf$/i.test(file.name));
  if(pdf&&!/\.pdf$/i.test(file.name))throw new Error("ATTACHMENT_INVALID");
  // Match Android's format, signature and 9 MB limit; reject disguised uploads.
  const contentType=pdf?"application/pdf":file.type;
  const buffer=pdf?validateDecodedPdf(await file.arrayBuffer()):validateDecodedImage(await file.arrayBuffer(),contentType,MAX_EXPENSE_ATTACHMENT_BYTES);
  const ext=pdf?"pdf":({"image/jpeg":"jpg","image/png":"png","image/webp":"webp"} as Record<string,string>)[contentType];
  await assertBusinessAccess(businessId);
  const {data:expense,error:lookupError}=await supabase.from("expenses")
    .select("id,attachment_storage_key").eq("business_id",businessId).eq("id",expenseId).maybeSingle();
  if(lookupError||!expense||expense.attachment_storage_key)throw new Error("ATTACHMENT_UNAVAILABLE");
  const key=`${businessId}/${expenseId}/${crypto.randomUUID()}.${ext}`;
  const {error:uploadError}=await supabase.storage.from("expense-attachments").upload(key,buffer,{contentType,upsert:false,cacheControl:"3600"});
  if(uploadError)throw new Error("ATTACHMENT_UPLOAD_FAILED");
  const {data:updated,error:updateError}=await supabase.from("expenses")
    .update({attachment_storage_key:key,attachment_original_name:file.name,updated_at:new Date().toISOString()})
    .eq("business_id",businessId).eq("id",expenseId).is("attachment_storage_key",null).select("id").maybeSingle();
  if(updateError||!updated){
    await supabase.storage.from("expense-attachments").remove([key]);
    throw new Error("ATTACHMENT_SAVE_FAILED");
  }
}

export async function setWebAttendance(businessId:string,participantId:string,lessonId:string,attendance:string){
  assertWebAttendance(attendance);
  await assertBusinessAccess(businessId);
  // Preserve payment status and paid_at; changing attendance is not a payment transaction.
  const {data,error}=await supabase.from("lesson_participants").update({attendance_status:attendance,updated_at:new Date().toISOString()})
    .eq("business_id",businessId).eq("lesson_id",lessonId).eq("id",participantId).select("id").maybeSingle();
  if(error||!data)throw new Error("SAVE_FAILED");
}
