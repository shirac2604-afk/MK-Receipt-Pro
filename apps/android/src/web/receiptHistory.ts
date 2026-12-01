import type {WebReceipt} from "./readModel";

export type ReceiptStatusFilter="all"|"active"|"cancelled";
export type ReceiptYearFilter="all"|number;

export function receiptYears(receipts:readonly WebReceipt[]):number[]{
 return [...new Set(receipts.map(row=>Number(row.payment_date.slice(0,4))).filter(year=>Number.isInteger(year)&&year>=1900&&year<=9999))].sort((a,b)=>b-a);
}

export function filterReceiptHistory(receipts:readonly WebReceipt[],searchText:string,year:ReceiptYearFilter,status:ReceiptStatusFilter):WebReceipt[]{
 const search=searchText.trim().toLocaleLowerCase("he-IL");
 return receipts.filter(row=>(year==="all"||row.payment_date.slice(0,4)===String(year))
  &&(status==="all"||row.status===status)
  &&(!search||`${row.receipt_number} ${row.client_name} ${row.description}`.toLocaleLowerCase("he-IL").includes(search)))
  .sort((a,b)=>b.receipt_number-a.receipt_number);
}

export function receiptHistoryTotals(receipts:readonly WebReceipt[]){
 return receipts.reduce((totals,row)=>{
  if(row.status==="active"){
   totals.activeCount++;
   totals.activeAmountAgorot+=row.amount_agorot;
  }else if(row.status==="cancelled")totals.cancelledCount++;
  return totals;
 },{activeCount:0,cancelledCount:0,activeAmountAgorot:0});
}
