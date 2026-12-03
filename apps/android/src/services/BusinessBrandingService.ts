import * as ImagePicker from "expo-image-picker";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {encode} from "base64-arraybuffer";
import {supabase} from "../lib/supabase";
import {assertTrustedSupabaseSignedUrl} from "../security/TrustedExternalUrl";
import {ALLOWED_IMAGE_MIMES,decodeAndValidateImage,validateDecodedImage} from "../security/SafeImage";
import {businessLogoLocation} from "../security/BusinessLogoScope";

const BUCKET="business-branding";
const MAX_LOGO_BYTES=5*1024*1024;
const logoCacheKey=(businessId:string)=>`mk_business_logo_v1:${businessId}`;

export interface PickedBusinessLogo{
  base64:string;
  mimeType:string;
}

export async function pickBusinessLogo():Promise<PickedBusinessLogo|null>{
  const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
  if(!permission.granted)throw new Error("MEDIA_LIBRARY_PERMISSION_REQUIRED");

  const result=await ImagePicker.launchImageLibraryAsync({
    mediaTypes:["images"],
    allowsEditing:true,
    aspect:[1,1],
    quality:0.9,
    base64:true
  });
  if(result.canceled)return null;
  const asset=result.assets[0];
  if(!asset?.base64)throw new Error("BUSINESS_LOGO_DATA_MISSING");
  const mime=asset.mimeType||"";
  if(!ALLOWED_IMAGE_MIMES.has(mime))throw new Error("UNSUPPORTED_BUSINESS_LOGO_TYPE");
  try{decodeAndValidateImage(asset.base64,mime,MAX_LOGO_BYTES)}
  catch(error){
    const code=error instanceof Error?error.message:"BUSINESS_LOGO_INVALID";
    if(code==="IMAGE_TOO_LARGE")throw new Error("BUSINESS_LOGO_TOO_LARGE");
    if(code==="UNSUPPORTED_IMAGE_TYPE")throw new Error("UNSUPPORTED_BUSINESS_LOGO_TYPE");
    throw new Error("BUSINESS_LOGO_CONTENT_INVALID");
  }
  return {base64:asset.base64,mimeType:mime};
}

export async function uploadBusinessLogo(businessId:string,logo:PickedBusinessLogo){
  let buffer:ArrayBuffer;
  try{buffer=decodeAndValidateImage(logo.base64,logo.mimeType,MAX_LOGO_BYTES)}
  catch(error){
    const code=error instanceof Error?error.message:"BUSINESS_LOGO_INVALID";
    if(code==="IMAGE_TOO_LARGE")throw new Error("BUSINESS_LOGO_TOO_LARGE");
    if(code==="UNSUPPORTED_IMAGE_TYPE")throw new Error("UNSUPPORTED_BUSINESS_LOGO_TYPE");
    throw new Error("BUSINESS_LOGO_CONTENT_INVALID");
  }
  const storageKey=`${businessId}/logo`;
  const {error}=await supabase.storage.from(BUCKET).upload(
    storageKey,
    buffer,
    {contentType:logo.mimeType,cacheControl:"3600",upsert:true}
  );
  if(error)throw error;

  const {error:updateError}=await supabase.from("businesses")
    .update({logo_storage_key:storageKey,updated_at:new Date().toISOString()})
    .eq("id",businessId);
  if(updateError)throw updateError;
  return storageKey;
}

export async function getBusinessLogoDataUrl(storageKey:string|null|undefined,businessId:string):Promise<string|null>{
  if(!storageKey)return null;
  const location=businessLogoLocation(businessId,storageKey);
  const {data,error}=await supabase.storage.from(location.bucket).createSignedUrl(location.key,300);
  if(error)throw error;
  const trustedUrl=assertTrustedSupabaseSignedUrl(data.signedUrl);
  const response=await fetch(trustedUrl,{redirect:"error"});
  if(!response.ok)throw new Error(`BUSINESS_LOGO_DOWNLOAD_HTTP_${response.status}`);
  const rawContentType=response.headers.get("content-type")||"";
  const contentType=(rawContentType.split(";",1)[0]??"").trim().toLowerCase();
  if(!ALLOWED_IMAGE_MIMES.has(contentType))throw new Error("UNSUPPORTED_BUSINESS_LOGO_TYPE");
  const declaredLength=Number(response.headers.get("content-length")||0);
  if(Number.isFinite(declaredLength)&&declaredLength>MAX_LOGO_BYTES)throw new Error("BUSINESS_LOGO_TOO_LARGE");
  const buffer=await response.arrayBuffer();
  try{validateDecodedImage(buffer,contentType,MAX_LOGO_BYTES)}
  catch(error){
    const code=error instanceof Error?error.message:"BUSINESS_LOGO_INVALID";
    if(code==="IMAGE_TOO_LARGE")throw new Error("BUSINESS_LOGO_TOO_LARGE");
    if(code==="UNSUPPORTED_IMAGE_TYPE")throw new Error("UNSUPPORTED_BUSINESS_LOGO_TYPE");
    throw new Error("BUSINESS_LOGO_CONTENT_INVALID");
  }
  const dataUrl=`data:${contentType};base64,${encode(buffer)}`;
  // The fallback is scoped to the current business and its exact logo key.
  try{await AsyncStorage.setItem(logoCacheKey(businessId),JSON.stringify({key:storageKey,dataUrl}))}catch{}
  return dataUrl;
}

export async function getCachedBusinessLogoDataUrl(storageKey:string,businessId:string):Promise<string|null>{
 try{
  businessLogoLocation(businessId,storageKey);
  const raw=await AsyncStorage.getItem(logoCacheKey(businessId));
  if(!raw)return null;
  const entry=JSON.parse(raw) as {key?:string;dataUrl?:string};
  if(entry.key!==storageKey||typeof entry.dataUrl!=="string")return null;
  const match=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(entry.dataUrl);
  if(!match?.[1]||!match[2]||entry.dataUrl.length>7*1024*1024)return null;
  decodeAndValidateImage(match[2],match[1],MAX_LOGO_BYTES);
  return entry.dataUrl;
 }catch{return null}
}
