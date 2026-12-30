type Scope={businessId:string;deviceId:string};
export type NativeReceiptRequest=Scope&{requestId:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const key=(businessId:string)=>`mk-native-receipt-v1:${businessId}`;
type Store=Pick<Storage,"getItem"|"setItem"|"removeItem">;

export function beginNativeReceipt(store:Store,scope:Scope,newUuid:()=>string){
 if(!uuid.test(scope.businessId)||!uuid.test(scope.deviceId))throw new Error("RECEIPT_PENDING_SCOPE_CHANGED");
 const raw=store.getItem(key(scope.businessId));
 if(raw!==null){
  const request=JSON.parse(raw) as NativeReceiptRequest;
  if(!request||!uuid.test(request.requestId)||request.businessId!==scope.businessId||request.deviceId!==scope.deviceId)throw new Error("RECEIPT_PENDING_SCOPE_CHANGED");
  return {request,reused:true};
 }
 const request={...scope,requestId:newUuid()};
 if(!uuid.test(request.requestId))throw new Error("RECEIPT_REQUEST_ID_REQUIRED");
 store.setItem(key(scope.businessId),JSON.stringify(request));
 return {request,reused:false};
}

export function acknowledgeNativeReceipt(store:Store,request:NativeReceiptRequest){
 const raw=store.getItem(key(request.businessId));
 if(raw===null||JSON.parse(raw).requestId!==request.requestId)throw new Error("RECEIPT_PENDING_MARKER_MISMATCH");
 store.removeItem(key(request.businessId));
}
