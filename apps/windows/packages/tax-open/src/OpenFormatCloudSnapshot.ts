import type {BusinessSettingsRecord, OpenFormatExportInput, PaymentMethod} from "../../database/src/types";

export type OpenFormatBusiness = Pick<BusinessSettingsRecord, "businessName"|"ownerName"|"businessNumber"|"taxStatus"|"address">;
export interface ExportReceiptRow {
  id:string; receipt_number:number; payment_date:string; issued_at:string; client_name:string; client_phone:string|null;
  amount_agorot:number; payment_method:PaymentMethod; reference_number:string|null; status:"active"|"cancelled";
}

const FIRST_RECEIPT_NUMBER=1001;
const invalid=():never=>{throw new Error("OPEN_FORMAT_SNAPSHOT_INCOMPLETE");};
const object=(value:unknown):Record<string,unknown>=>{
  if(!value||typeof value!=="object"||Array.isArray(value))return invalid();
  return value as Record<string,unknown>;
};
const integer=(value:unknown):number=>{
  if(typeof value!=="number"||!Number.isSafeInteger(value))return invalid();
  return value;
};
const string=(value:unknown):string=>{
  if(typeof value!=="string")return invalid();
  return value;
};
const nullableString=(value:unknown):string|null=>value===null?null:string(value);
const array=(value:unknown):unknown[]=>Array.isArray(value)?value:invalid();
const isDate=(value:unknown):value is string=>{
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const parsed=new Date(value+"T00:00:00Z");
  return Number.isFinite(parsed.valueOf())&&parsed.toISOString().slice(0,10)===value;
};
export function assertOpenFormatDateRange(input:Pick<OpenFormatExportInput,"fromDate"|"toDate">):void{
  if(!isDate(input.fromDate)||!isDate(input.toDate)||input.fromDate>input.toDate)
    throw new Error("OPEN_FORMAT_INVALID_DATE_RANGE");
}

function missing(first:number,last:number):never{
  throw new Error("OPEN_FORMAT_SEQUENCE_GAP: "+(first===last?first:first+"–"+last));
}

/** Validate the complete business sequence BEFORE filtering the requested date range. */
export function validateOpenFormatSnapshot(raw:unknown,input:OpenFormatExportInput){
  assertOpenFormatDateRange(input);
  const source=object(raw);
  const seq=object(source.sequence);
  const last=integer(seq.lastIssuedNumber),next=integer(seq.nextNumber);
  const history=array(source.history),receipts=array(source.receipts);
  const historyCount=integer(source.historyCount),periodCount=integer(source.periodCount);
  if(historyCount!==history.length||periodCount!==receipts.length||historyCount>100000||periodCount>20000)
    return invalid();
  if(last<FIRST_RECEIPT_NUMBER-1||next<=last||next<FIRST_RECEIPT_NUMBER)
    throw new Error("OPEN_FORMAT_SEQUENCE_INCONSISTENT");
  const entries=history.map(value=>{
    const item=object(value), number=integer(item.number);
    if(!isDate(item.date))return invalid();
    return {number,date:item.date};
  }).sort((a,b)=>a.number-b.number);
  let expected=FIRST_RECEIPT_NUMBER;
  for(const entry of entries){
    if(entry.number<expected)throw new Error("OPEN_FORMAT_SEQUENCE_DUPLICATE_OR_INVALID: "+entry.number);
    if(entry.number>expected)missing(expected,entry.number-1);
    if(entry.number>last)throw new Error("OPEN_FORMAT_SEQUENCE_INCONSISTENT");
    expected++;
  }
  if(expected<=last)missing(expected,last);
  // A reservation that advanced next_number but has no issued receipt is not silently ignored.
  // This includes unresolved, expired and cancelled reservations, without renumbering them.
  if(next>last+1)missing(last+1,next-1);

  const inRange=entries.filter(row=>row.date>=input.fromDate&&row.date<=input.toDate);
  if(inRange.length!==periodCount)return invalid();
  const rows:ExportReceiptRow[]=receipts.map<ExportReceiptRow>(value=>{
    const row=object(value);
    const paymentMethod=string(row.payment_method);
    const status=string(row.status);
    if(!["cash","bank_transfer","bit","paybox"].includes(paymentMethod)||
       (status!=="active"&&status!=="cancelled")||!isDate(row.payment_date))return invalid();
    const id=string(row.id),issuedAt=string(row.issued_at),amount=integer(row.amount_agorot);
    if(!id||!Number.isFinite(Date.parse(issuedAt))||amount<=0)return invalid();
    return {id,receipt_number:integer(row.receipt_number),payment_date:row.payment_date,
      issued_at:issuedAt,client_name:string(row.client_name),client_phone:nullableString(row.client_phone),
      amount_agorot:amount,payment_method:paymentMethod as PaymentMethod,
      reference_number:nullableString(row.reference_number),status};
  }).sort((a,b)=>a.receipt_number-b.receipt_number);
  if(new Set(rows.map(row=>row.id)).size!==rows.length||
     rows.some((row,i)=>row.receipt_number!==inRange[i]?.number||row.payment_date!==inRange[i]?.date))
    return invalid();

  const businessRow=object(source.business);
  const business:OpenFormatBusiness={
    businessName:string(businessRow.businessName),ownerName:string(businessRow.ownerName),
    businessNumber:string(businessRow.businessNumber),taxStatus:string(businessRow.taxStatus),
    address:nullableString(businessRow.address)
  };
  const snapshotAt=string(source.snapshotAt);
  if(!Number.isFinite(Date.parse(snapshotAt)))return invalid();
  return {business,rows,audit:{source:"supabase_rpc",snapshotAt,historyCount,periodCount,
    firstReceiptNumber:FIRST_RECEIPT_NUMBER,lastIssuedNumber:last,nextNumber:next}};
}
