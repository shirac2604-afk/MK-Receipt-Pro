const ID_PATTERN=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function webDeviceStorageKey(userId:string,businessId:string){
 if(!ID_PATTERN.test(userId)||!ID_PATTERN.test(businessId))throw new Error("INVALID_DEVICE_SCOPE");
 return `mk_web_device_v1:${userId}:${businessId}`;
}

export function browserDeviceKey(storage:Pick<Storage,"getItem"|"setItem">,userId:string,businessId:string,newId:()=>string){
 const key=webDeviceStorageKey(userId,businessId);
 const saved=storage.getItem(key);
 if(saved){
  if(!ID_PATTERN.test(saved))throw new Error("INVALID_STORED_DEVICE_KEY");
  return saved;
 }
 const created=newId();
 if(!ID_PATTERN.test(created))throw new Error("INVALID_GENERATED_DEVICE_KEY");
 storage.setItem(key,created);
 return created;
}
