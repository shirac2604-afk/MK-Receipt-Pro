import {
  assertTaxAuthorityApiCanTransmit,
  getTaxAuthorityStatusUrl,
  getTaxAuthorityUploadLinksUrl,
  uploadByteRange,
  TAX_AUTHORITY_API_2027,
  type TaxAuthorityApi2027Config,
  type TaxAuthorityFileStatusRequestItem,
  type TaxAuthorityFileStatusResponseItem,
  type TaxAuthorityUploadFileDescriptor,
  type TaxAuthorityUploadLinksRequest,
  type TaxAuthorityUploadLinksResponse,
  validateTaxAuthorityUploadLinksRequest,
} from "./TaxAuthorityApi2027";

export interface TaxAuthorityOAuthTokenProvider {
  getAccessToken():Promise<string>;
}

export interface TaxAuthorityHttpTransport {
  fetch(input:string,init?:RequestInit):Promise<Response>;
}

export interface TaxAuthorityUploadPayload {
  fileName:string;
  bytes:Uint8Array;
  contentType?:string;
}

export interface TaxAuthorityResumableUploadResult {
  fileUniqueId:string;
  bytesUploaded:number;
  finalHttpStatus:number;
}

export interface TaxAuthorityApi2027ClientOptions {
  config:TaxAuthorityApi2027Config;
  tokenProvider:TaxAuthorityOAuthTokenProvider;
  transport?:TaxAuthorityHttpTransport;
}

function requireBearerToken(value:string):string {
  if(typeof value!=="string"||!value.trim()||/\s/.test(value))throw new Error("TAX_AUTHORITY_API_2027_INVALID_ACCESS_TOKEN");
  return value;
}

function object(value:unknown):Record<string,unknown> {
  if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("TAX_AUTHORITY_API_2027_INVALID_JSON_RESPONSE");
  return value as Record<string,unknown>;
}

function identifier(value:unknown):value is string {
  return typeof value==="string"&&value.length>0&&value.length<=512&&value.trim()===value&&!/[\x00-\x1f\x7f]/.test(value);
}

// Restrict the current preparation to Google's documented storage origin.
// Additional origins require review; never follow arbitrary redirected URLs.
function trustedStorageUrl(value:unknown):string {
  if(typeof value==="string"){
    try {
      const url=new URL(value);
      if(url.origin==="https://storage.googleapis.com"&&!url.username&&!url.password&&!url.hash)return value;
    } catch { /* never expose the signed URL */ }
  }
  throw new Error("TAX_AUTHORITY_API_2027_UNTRUSTED_STORAGE_URL");
}

function descriptorRange(descriptor:TaxAuthorityUploadFileDescriptor):{min:number;max:number} {
  const range=uploadByteRange(descriptor.headers?.["x-goog-content-length-range"]);
  if(!range)throw new Error("TAX_AUTHORITY_API_2027_INVALID_UPLOAD_SIZE_HEADER");
  if(descriptor.headers["x-goog-resumable"]!=="start")throw new Error("TAX_AUTHORITY_API_2027_INVALID_RESUMABLE_HEADER");
  return range;
}

function validateDescriptor(raw:unknown):TaxAuthorityUploadFileDescriptor {
  const value=object(raw);
  const headers=object(value.headers);
  if(!identifier(value.fileName)||!identifier(value.fileUniqueId)||
    typeof headers["x-goog-content-length-range"]!=="string"||
    typeof headers["x-goog-resumable"]!=="string")throw new Error("TAX_AUTHORITY_API_2027_INVALID_FILE_DESCRIPTOR");
  const result:TaxAuthorityUploadFileDescriptor={
    fileName:value.fileName,fileUniqueId:value.fileUniqueId,signUrl:trustedStorageUrl(value.signUrl),
    headers:{"x-goog-content-length-range":headers["x-goog-content-length-range"],"x-goog-resumable":headers["x-goog-resumable"]},
  };
  descriptorRange(result);
  return result;
}

function ensureSandboxPayloadAllowed(config:TaxAuthorityApi2027Config,payload:TaxAuthorityUploadPayload):void {
  if(!(payload.bytes instanceof Uint8Array)||payload.bytes.byteLength===0)throw new Error("TAX_AUTHORITY_API_2027_EMPTY_FILE");
  if(config.environment!=="sandbox")return;
  // March specification: artificial PDF fixtures only, max 1 MB. Signature check
  // is just a guard against accidentally sending TXT, not a full PDF validator.
  if(!payload.fileName.toLowerCase().endsWith(".pdf")||payload.contentType?.toLowerCase()!=="application/pdf"||
    ![37,80,68,70,45].every((value,index)=>payload.bytes[index]===value))throw new Error("TAX_AUTHORITY_API_2027_SANDBOX_PDF_ONLY");
  if(payload.bytes.byteLength>TAX_AUTHORITY_API_2027.sandboxUploadLimitBytes)throw new Error("TAX_AUTHORITY_API_2027_SANDBOX_FILE_TOO_LARGE");
}

export class TaxAuthorityApi2027Client {
  private readonly transport:TaxAuthorityHttpTransport;
  constructor(private readonly options:TaxAuthorityApi2027ClientOptions){
    this.transport=options.transport??{fetch:(input,init)=>fetch(input,init)};
  }

  private async request(url:string,init:RequestInit):Promise<Response> {
    try{return await this.transport.fetch(url,{...init,redirect:"manual"});}
    catch{throw new Error("TAX_AUTHORITY_API_2027_NETWORK_FAILURE");}
  }

  private async json(response:Response):Promise<unknown> {
    try{return await response.json();}
    catch{throw new Error("TAX_AUTHORITY_API_2027_INVALID_JSON_RESPONSE");}
  }

  async requestUploadLinks(input:TaxAuthorityUploadLinksRequest):Promise<TaxAuthorityUploadLinksResponse> {
    assertTaxAuthorityApiCanTransmit(this.options.config);
    const issues=validateTaxAuthorityUploadLinksRequest(input);
    if(issues.length)throw new Error(`TAX_AUTHORITY_API_2027_INVALID_REQUEST: ${issues.join(" | ")}`);
    const token=requireBearerToken(await this.options.tokenProvider.getAccessToken());
    // Keep leading zeros locally; N9 is a JSON number on the wire.
    const body={caseNumber:Number(input.caseNumber),startPeriod:input.startPeriod,endPeriod:input.endPeriod,
      ...(input.representorCompanyId!==undefined?{representorCompanyId:input.representorCompanyId}:{})};
    const response=await this.request(getTaxAuthorityUploadLinksUrl(this.options.config.environment),{
      method:"POST",
      headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
      body:JSON.stringify(body),
    });
    if(!response.ok)throw new Error(`TAX_AUTHORITY_API_2027_UPLOAD_LINKS_HTTP_${response.status}`);
    const result=object(await this.json(response));
    if(result.success===false){
      const error=object(result.error);
      if(typeof error.errorCode!=="number"||typeof error.message!=="string")throw new Error("TAX_AUTHORITY_API_2027_INVALID_UPLOAD_LINKS_RESPONSE");
      return {success:false,data:null,error:{errorCode:error.errorCode,message:error.message}};
    }
    if(result.success!==true)throw new Error("TAX_AUTHORITY_API_2027_INVALID_UPLOAD_LINKS_RESPONSE");
    const data=object(result.data);
    if(!identifier(data.uniqueId)||!Array.isArray(data.files)||data.files.length!==2)throw new Error("TAX_AUTHORITY_API_2027_INVALID_UPLOAD_LINKS_RESPONSE");
    const files=data.files.map(validateDescriptor);
    if(files[0]!.fileUniqueId===files[1]!.fileUniqueId||files[0]!.fileName===files[1]!.fileName)throw new Error("TAX_AUTHORITY_API_2027_DUPLICATE_FILE_DESCRIPTOR");
    return {success:true,data:{uniqueId:data.uniqueId,files},error:null};
  }

  async initiateResumableUpload(descriptor:TaxAuthorityUploadFileDescriptor):Promise<string> {
    assertTaxAuthorityApiCanTransmit(this.options.config);
    const checked=validateDescriptor(descriptor);
    const response=await this.request(checked.signUrl,{method:"POST",headers:{...checked.headers}});
    if(response.status!==201)throw new Error(`TAX_AUTHORITY_API_2027_RESUMABLE_INIT_HTTP_${response.status}`);
    const location=response.headers.get("location")?.trim();
    if(!location)throw new Error("TAX_AUTHORITY_API_2027_RESUMABLE_LOCATION_MISSING");
    return trustedStorageUrl(location);
  }

  async uploadFile(descriptor:TaxAuthorityUploadFileDescriptor,payload:TaxAuthorityUploadPayload):Promise<TaxAuthorityResumableUploadResult> {
    assertTaxAuthorityApiCanTransmit(this.options.config);
    ensureSandboxPayloadAllowed(this.options.config,payload);
    const checked=validateDescriptor(descriptor);
    const {min,max}=descriptorRange(checked);
    const total=payload.bytes.byteLength;
    if(total<min||total>max)throw new Error("TAX_AUTHORITY_API_2027_FILE_OUTSIDE_SERVER_LIMIT");
    const uploadUrl=await this.initiateResumableUpload(checked);
    const chunkSize=TAX_AUTHORITY_API_2027.resumableChunkBytes;
    let finalHttpStatus=0;
    for(let start=0;start<total;start+=chunkSize){
      const endExclusive=Math.min(start+chunkSize,total);
      const response=await this.request(uploadUrl,{
        method:"PUT",
        headers:{"Content-Range":`bytes ${start}-${endExclusive-1}/${total}`,...(payload.contentType?{"Content-Type":payload.contentType}:{})},
        body:payload.bytes.slice(start,endExclusive),
      });
      finalHttpStatus=response.status;
      const isLast=endExclusive===total;
      if(isLast){
        if(![200,201].includes(response.status))throw new Error(`TAX_AUTHORITY_API_2027_FINAL_CHUNK_HTTP_${response.status}`);
      }else{
        if(response.status!==308||response.headers.get("range")!==`bytes=0-${endExclusive-1}`)throw new Error("TAX_AUTHORITY_API_2027_CHUNK_NOT_ACKNOWLEDGED");
      }
    }
    return {fileUniqueId:checked.fileUniqueId,bytesUploaded:total,finalHttpStatus};
  }

  async getFileStatuses(items:TaxAuthorityFileStatusRequestItem[]):Promise<TaxAuthorityFileStatusResponseItem[]> {
    assertTaxAuthorityApiCanTransmit(this.options.config);
    if(!items.length||items.some(item=>!identifier(item.fileName))||new Set(items.map(item=>item.fileName)).size!==items.length)throw new Error("TAX_AUTHORITY_API_2027_STATUS_INVALID_REQUEST");
    const url=getTaxAuthorityStatusUrl(this.options.config.environment);
    if(!url)throw new Error("TAX_AUTHORITY_API_2027_STATUS_URL_NOT_AVAILABLE");
    const token=requireBearerToken(await this.options.tokenProvider.getAccessToken());
    const response=await this.request(url,{
      method:"POST",
      headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
      body:JSON.stringify(items.map(({fileName})=>({fileName}))),
    });
    if(!response.ok)throw new Error(`TAX_AUTHORITY_API_2027_STATUS_HTTP_${response.status}`);
    const body=await this.json(response);
    if(!Array.isArray(body))throw new Error("TAX_AUTHORITY_API_2027_INVALID_STATUS_RESPONSE");
    const expected=new Set(items.map(item=>item.fileName));
    const results:TaxAuthorityFileStatusResponseItem[]=[];
    for(const raw of body){
      const item=object(raw);
      if(!identifier(item.fileName)||!expected.delete(item.fileName)||
        typeof item.isFound!=="boolean"||!["Uploaded","Approved","Rejected",""].includes(String(item.status))||
        typeof item.status!=="string"||typeof item.description!=="string"||
        typeof item.uploadedDate!=="string"||typeof item.updatedDate!=="string"||
        !(item.errorCode===null||Number.isInteger(item.errorCode))||
        !(item.errorMessage===null||typeof item.errorMessage==="string"))throw new Error("TAX_AUTHORITY_API_2027_INVALID_STATUS_RESPONSE");
      results.push(item as unknown as TaxAuthorityFileStatusResponseItem);
    }
    if(expected.size)throw new Error("TAX_AUTHORITY_API_2027_INCOMPLETE_STATUS_RESPONSE");
    return results;
  }
}
