export type PendingNativeReceipt={requestId:string;deviceId:string};
type Store={getItem(key:string):Promise<string|null>;setItem(key:string,value:string):Promise<void>;removeItem(key:string):Promise<void>};
const validUuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const key=(businessId:string)=>`mk_native_receipt_v1_${businessId}`;

export function nativeReceiptMarker(store:Store,newUuid:()=>string){
 async function read(businessId:string):Promise<PendingNativeReceipt|null>{
  const raw=await store.getItem(key(businessId));
  if(raw===null)return null;
  const pending=JSON.parse(raw) as PendingNativeReceipt;
  if(!pending||!validUuid.test(pending.requestId)||!validUuid.test(pending.deviceId))throw new Error("RECEIPT_PENDING_MARKER_INVALID");
  return pending;
 }
 async function begin(businessId:string,deviceId:string):Promise<{pending:PendingNativeReceipt;reused:boolean}>{
  if(!validUuid.test(businessId)||!validUuid.test(deviceId))throw new Error("DEVICE_NOT_REGISTERED");
  const existing=await read(businessId);
  if(existing){
   if(existing.deviceId!==deviceId)throw new Error("RECEIPT_PENDING_DEVICE_CHANGED");
   return {pending:existing,reused:true};
  }
  // Persist before sending RPC. No customer details, no expiry or silent reset.
  const pending={requestId:newUuid(),deviceId};
  if(!validUuid.test(pending.requestId))throw new Error("RECEIPT_REQUEST_ID_REQUIRED");
  await store.setItem(key(businessId),JSON.stringify(pending));
  return {pending,reused:false};
 }
 async function acknowledge(businessId:string,requestId:string):Promise<void>{
  const pending=await read(businessId);
  if(!pending||pending.requestId!==requestId)throw new Error("RECEIPT_PENDING_MARKER_MISMATCH");
  await store.removeItem(key(businessId));
 }
 return {begin,acknowledge};
}
