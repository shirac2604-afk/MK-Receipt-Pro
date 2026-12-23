import crypto from "node:crypto";
import type {
  TaxAuthorityFileStatusResponseItem,
  TaxAuthorityUploadFileDescriptor,
  TaxAuthorityUploadLinksRequest,
  TaxAuthorityUploadLinksResponse,
} from "./TaxAuthorityApi2027";
import type {
  TaxAuthorityResumableUploadResult,
  TaxAuthorityUploadPayload,
} from "./TaxAuthorityApi2027Client";

export type PreparedTransmissionStatus="Pending"|"Uploaded"|"Approved"|"Rejected"|"Error";
export type PreparedTransmissionFileKind="INI"|"BKM"|"OTHER";
export type StatusIdentifierMode="march-fileUniqueId"|"september-fileName";
export interface TaxAuthorityStatusFileRef {
  fileUniqueId:string;
  fileName:string;
}

export interface TaxAuthority2027ApiPort {
  requestUploadLinks(input:TaxAuthorityUploadLinksRequest):Promise<TaxAuthorityUploadLinksResponse>;
  uploadFile(descriptor:TaxAuthorityUploadFileDescriptor,payload:TaxAuthorityUploadPayload):Promise<TaxAuthorityResumableUploadResult>;
  getFileStatuses(items:Array<{fileName:string}>):Promise<TaxAuthorityFileStatusResponseItem[]>;
}

export interface TaxAuthority2027PersistencePort {
  create(input:{
    id:string;
    environment:"sandbox"|"production";
    caseNumber:string;
    startPeriod:string;
    endPeriod:string;
    transmissionUniqueId?:string|null;
    fileUniqueId:string;
    fileName:string;
    fileKind:PreparedTransmissionFileKind;
  }):unknown;
  updateStatus(input:{
    fileUniqueId:string;
    status:PreparedTransmissionStatus;
    description?:string;
    errorCode?:number|null;
    errorMessage?:string|null;
    uploadedAt?:string|null;
    statusUpdatedAt?:string|null;
  }):unknown;
}

export interface TaxAuthority2027PreparationServiceOptions {
  environment:"sandbox"|"production";
  api:TaxAuthority2027ApiPort;
  persistence:TaxAuthority2027PersistencePort;
  now?:()=>Date;
  createId?:()=>string;
}

export interface PreparedTaxAuthorityTransmission {
  transmissionUniqueId:string;
  files:TaxAuthorityUploadFileDescriptor[];
}

function mapStatus(item:TaxAuthorityFileStatusResponseItem):PreparedTransmissionStatus {
  if(!item.isFound||(item.errorCode!==null&&item.errorCode!==0)||item.errorMessage?.trim())return "Error";
  if(item.status==="Uploaded"||item.status==="Approved"||item.status==="Rejected")return item.status;
  return "Error";
}

function meaningfulDate(value:string):string|null {
  return value&&!value.startsWith("0001-")?value:null;
}

// Treat both files as a single submission. One approved file is never sufficient.
export function isTransmissionApproved(files:TaxAuthorityStatusFileRef[],statuses:TaxAuthorityFileStatusResponseItem[],mode:StatusIdentifierMode):boolean {
  const keys=files.map(file=>mode==="march-fileUniqueId"?file.fileUniqueId:file.fileName);
  return files.length===2&&new Set(keys).size===2&&statuses.length===2&&keys.every(key=>
    statuses.filter(item=>item.fileName===key&&mapStatus(item)==="Approved").length===1);
}

export class TaxAuthority2027PreparationService {
  private readonly now:()=>Date;
  private readonly createId:()=>string;

  constructor(private readonly options:TaxAuthority2027PreparationServiceOptions){
    if(options.environment!=="sandbox")throw new Error("TAX_AUTHORITY_API_2027_PRODUCTION_NOT_CONFIRMED");
    this.now=options.now??(()=>new Date());
    this.createId=options.createId??(()=>crypto.randomUUID());
  }

  async prepare(input:TaxAuthorityUploadLinksRequest):Promise<PreparedTaxAuthorityTransmission> {
    const response=await this.options.api.requestUploadLinks(input);
    if(!response.success||!response.data){
      throw new Error("TAX_AUTHORITY_API_2027_PREPARE_FAILED");
    }
    const {files}=response.data;
    if(files.length!==2||new Set(files.map(file=>file.fileUniqueId)).size!==2||new Set(files.map(file=>file.fileName)).size!==2)
      throw new Error("TAX_AUTHORITY_API_2027_INVALID_FILE_PAIR");
    // March contract: first descriptor is INI; second BKM. Names may include suffixes.
    for(const [index,descriptor] of files.entries()){
      this.options.persistence.create({
        id:this.createId(),
        environment:this.options.environment,
        caseNumber:input.caseNumber,
        startPeriod:input.startPeriod,
        endPeriod:input.endPeriod,
        transmissionUniqueId:response.data.uniqueId,
        fileUniqueId:descriptor.fileUniqueId,
        fileName:descriptor.fileName,
        fileKind:index===0?"INI":"BKM",
      });
    }
    return {transmissionUniqueId:response.data.uniqueId,files:response.data.files};
  }

  async upload(descriptor:TaxAuthorityUploadFileDescriptor,payload:TaxAuthorityUploadPayload):Promise<TaxAuthorityResumableUploadResult> {
    try{
      const result=await this.options.api.uploadFile(descriptor,payload);
      if(result.fileUniqueId!==descriptor.fileUniqueId||result.bytesUploaded!==payload.bytes.byteLength||result.bytesUploaded<=0||![200,201].includes(result.finalHttpStatus))
        throw new Error("TAX_AUTHORITY_API_2027_UPLOAD_NOT_COMPLETE");
      const at=this.now().toISOString();
      this.options.persistence.updateStatus({fileUniqueId:descriptor.fileUniqueId,status:"Uploaded",uploadedAt:at,statusUpdatedAt:at});
      return result;
    }catch{
      this.options.persistence.updateStatus({
        fileUniqueId:descriptor.fileUniqueId,
        status:"Error",
        errorMessage:"TAX_AUTHORITY_API_2027_UPLOAD_FAILED",
        statusUpdatedAt:this.now().toISOString(),
      });
      throw new Error("TAX_AUTHORITY_API_2027_UPLOAD_FAILED");
    }
  }

  // March says fileUniqueId; September says fileName but shows a UUID example.
  // Require the caller to select a mode explicitly during sandbox verification.
  async refreshStatuses(files:TaxAuthorityStatusFileRef[],mode:StatusIdentifierMode):Promise<TaxAuthorityFileStatusResponseItem[]> {
    if(mode!=="march-fileUniqueId"&&mode!=="september-fileName")throw new Error("TAX_AUTHORITY_API_2027_STATUS_IDENTIFIER_UNCONFIRMED");
    const refs=new Map<string,string>();
    for(const file of files){
      const key=mode==="march-fileUniqueId"?file.fileUniqueId:file.fileName;
      if(!key||!file.fileUniqueId||refs.has(key))throw new Error("TAX_AUTHORITY_API_2027_INVALID_FILE_IDS");
      refs.set(key,file.fileUniqueId);
    }
    if(refs.size===0)throw new Error("TAX_AUTHORITY_API_2027_NO_FILE_IDS");
    const statuses=await this.options.api.getFileStatuses([...refs.keys()].map(fileName=>({fileName})));
    if(statuses.length!==refs.size||new Set(statuses.map(item=>item.fileName)).size!==refs.size||statuses.some(item=>!refs.has(item.fileName)))
      throw new Error("TAX_AUTHORITY_API_2027_INCOMPLETE_STATUS_RESPONSE");
    for(const item of statuses){
      this.options.persistence.updateStatus({
        fileUniqueId:refs.get(item.fileName)!,
        status:mapStatus(item),
        description:item.description||"",
        errorCode:item.errorCode,
        errorMessage:item.errorMessage,
        uploadedAt:meaningfulDate(item.uploadedDate),
        statusUpdatedAt:meaningfulDate(item.updatedDate)||this.now().toISOString(),
      });
    }
    return statuses;
  }
}
