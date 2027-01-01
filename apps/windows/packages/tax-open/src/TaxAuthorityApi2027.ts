export type TaxAuthorityApiEnvironment="sandbox"|"production";

export type TaxAuthorityFileStatus="Uploaded"|"Approved"|"Rejected"|"";

export interface TaxAuthorityUploadLinksRequest {
  caseNumber:string;
  startPeriod:string;
  endPeriod:string;
  representorCompanyId?:number;
}

export interface TaxAuthorityUploadHeaders {
  "x-goog-content-length-range":string;
  "x-goog-resumable":string;
}

export interface TaxAuthorityUploadFileDescriptor {
  fileName:string;
  signUrl:string;
  fileUniqueId:string;
  headers:TaxAuthorityUploadHeaders;
}

export interface TaxAuthorityUploadLinksData {
  uniqueId:string;
  files:TaxAuthorityUploadFileDescriptor[];
}

export interface TaxAuthorityApiError {
  errorCode:number;
  message:string;
}

export interface TaxAuthorityUploadLinksResponse {
  success:boolean;
  data:TaxAuthorityUploadLinksData|null;
  error:TaxAuthorityApiError|null;
}

export interface TaxAuthorityFileStatusRequestItem {
  fileName:string;
}

export interface TaxAuthorityFileStatusResponseItem {
  fileName:string;
  status:TaxAuthorityFileStatus;
  description:string;
  uploadedDate:string;
  updatedDate:string;
  isFound:boolean;
  errorCode:number|null;
  errorMessage:string|null;
}

export interface TaxAuthorityApi2027Config {
  environment:TaxAuthorityApiEnvironment;
  enabled:boolean;
}

export const TAX_AUTHORITY_API_2027={
  specificationEdition:"1.0 / 3.2026",
  statusSpecificationDate:"2026-09-23",
  requiredFrom:"2027-01-01",
  uploadLinks:{
    sandbox:"https://ita-api.taxes.gov.il/shaam/tsandbox/UniStructFileUploadLinksApi/v1/UploadingFile/GetUrlsForUploadingFiles",
    production:"https://openapi.taxes.gov.il/shaam/production/UniStructFileUploadLinksApi/v1/UploadingFile/GetUrlsForUploadingFiles",
  },
  fileStatus:{
    sandbox:"https://ita-api.taxes.gov.il/shaam/tsandbox/FilesStatusApi/v1/Files/get-file-status",
    production:"https://ita-api.taxes.gov.il/shaam/production/FilesStatusApi/v1/Files/get-file-status",
  },
  oauth:"OAuth2: User Restricted",
  resumableChunkBytes:1_048_576,
  sandboxUploadLimitBytes:1_048_576,
} as const;

const DATE_PATTERN=/^\d{4}-\d{2}-\d{2}$/;
function isDate(value:string):boolean {
  if(typeof value!=="string"||!DATE_PATTERN.test(value)||value.startsWith("0000"))return false;
  const date=new Date(value+"T00:00:00.000Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}

export function validateTaxAuthorityUploadLinksRequest(input:TaxAuthorityUploadLinksRequest):string[] {
  const issues:string[]=[];
  if(typeof input.caseNumber!=="string"||!/^\d{9}$/.test(input.caseNumber)||Number(input.caseNumber)===0)issues.push("caseNumber must contain exactly 9 digits");
  if(!isDate(input.startPeriod))issues.push("startPeriod must use YYYY-MM-DD");
  if(!isDate(input.endPeriod))issues.push("endPeriod must use YYYY-MM-DD");
  if(isDate(input.startPeriod)&&isDate(input.endPeriod)&&input.startPeriod>input.endPeriod)issues.push("startPeriod must not be later than endPeriod");
  if(input.representorCompanyId!==undefined&&(!Number.isInteger(input.representorCompanyId)||input.representorCompanyId<=0||input.representorCompanyId>999_999_999))issues.push("representorCompanyId must be numeric when supplied");
  return issues;
}

export function getTaxAuthorityUploadLinksUrl(environment:TaxAuthorityApiEnvironment):string {
  return TAX_AUTHORITY_API_2027.uploadLinks[environment];
}

export function getTaxAuthorityStatusUrl(environment:TaxAuthorityApiEnvironment):string|null {
  return TAX_AUTHORITY_API_2027.fileStatus[environment];
}

export function assertTaxAuthorityApiCanTransmit(config:TaxAuthorityApi2027Config):void {
  if(config.environment!=="sandbox"&&config.environment!=="production")throw new Error("TAX_AUTHORITY_API_2027_INVALID_ENVIRONMENT");
  if(!config.enabled)throw new Error("TAX_AUTHORITY_API_2027_DISABLED");
  // Published URLs do not establish permission or readiness. This HOLD is unconditional.
  if(config.environment==="production"){
    throw new Error("TAX_AUTHORITY_API_2027_PRODUCTION_NOT_CONFIRMED");
  }
}

export function uploadByteRange(value:string):{min:number;max:number}|null {
  if(typeof value!=="string")return null;
  const match=/^\s*(\d+)\s*,\s*(\d+)\s*$/.exec(value);
  if(!match)return null;
  const min=Number(match[1]),max=Number(match[2]);
  return Number.isSafeInteger(min)&&Number.isSafeInteger(max)&&min<=max&&max>0?{min,max}:null;
}

export function maximumUploadBytesFromHeader(value:string):number|null {
  return uploadByteRange(value)?.max??null;
}

export function isFinalTaxAuthorityFileStatus(status:TaxAuthorityFileStatus):boolean {
  return status==="Approved"||status==="Rejected";
}
