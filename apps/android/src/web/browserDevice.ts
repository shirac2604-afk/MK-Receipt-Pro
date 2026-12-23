import {supabase} from "../lib/supabase";
import {assertBusinessAccess} from "./writeModel";
import {browserDeviceKey} from "./browserDeviceIdentity";

// Call only when browser issuance is released. Never rotate a key after
// DEVICE_REVOKED: a revoked device must retain its server-side tombstone.
export async function registerBrowserDevice(businessId:string){
 const {data:{user},error:userError}=await supabase.auth.getUser();
 if(userError||!user)throw new Error("AUTH_REQUIRED");
 await assertBusinessAccess(businessId);
 const deviceKey=browserDeviceKey(localStorage,user.id,businessId,()=>crypto.randomUUID());
 const {data,error}=await supabase.rpc("register_device",{
  p_business_id:businessId,
  p_device_key:deviceKey,
  p_platform:"web",
  p_display_name:"דפדפן"
 });
 if(error)throw error;
 if(!data)throw new Error("DEVICE_REGISTRATION_FAILED");
 return String(data);
}
