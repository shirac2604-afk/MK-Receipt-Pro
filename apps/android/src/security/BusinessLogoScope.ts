const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Android and Windows historically upload the same business logo to different
// private buckets. Choose the bucket from a strictly scoped key, not from a
// database-provided arbitrary path.
export function businessLogoLocation(businessId:string,key:string):{
 bucket:"business-branding"|"business-assets";key:string
}{
 if(!UUID.test(businessId))throw new Error("INVALID_BUSINESS_LOGO_SCOPE");
 if(key===`${businessId}/logo`)return {bucket:"business-branding",key};
 if(new RegExp(`^${businessId}/branding/logo\\.(?:png|jpe?g|webp)$`,"i").test(key))
  return {bucket:"business-assets",key};
 throw new Error("INVALID_BUSINESS_LOGO_SCOPE");
}
