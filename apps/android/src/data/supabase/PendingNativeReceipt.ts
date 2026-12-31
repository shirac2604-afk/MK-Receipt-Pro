import * as SecureStore from "expo-secure-store";
import {randomUUID} from "expo-crypto";
import {getCloudDeviceId} from "./DeviceRepository";
import {nativeReceiptMarker} from "./nativeReceiptMarker";

const marker=nativeReceiptMarker({
 getItem:key=>SecureStore.getItemAsync(key),
 setItem:(key,value)=>SecureStore.setItemAsync(key,value),
 removeItem:key=>SecureStore.deleteItemAsync(key)
},randomUUID);

export async function beginNativeReceipt(businessId:string){
 const deviceId=await getCloudDeviceId();
 if(!deviceId)throw new Error("DEVICE_NOT_REGISTERED");
 return marker.begin(businessId,deviceId);
}
export const acknowledgeNativeReceipt=marker.acknowledge;
