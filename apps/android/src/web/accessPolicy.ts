export function belongsToBusiness(businessId:string,storageKey:string|null):boolean{
  return !!businessId && !!storageKey && storageKey.startsWith(`${businessId}/`)
    && !storageKey.split("/").some(part=>part===".."||part==="."||part==="");
}

type ReceiptPdfKeys={status:string;pdf_storage_key:string|null;cancellation_pdf_storage_key:string|null};

export function selectReceiptPdfStorageKey(businessId:string,receipt:ReceiptPdfKeys){
 const cancellation=receipt.status==="cancelled"&&!!receipt.cancellation_pdf_storage_key;
 const key=cancellation?receipt.cancellation_pdf_storage_key:receipt.pdf_storage_key;
 if(!key||!belongsToBusiness(businessId,key))throw new Error("PDF_NOT_AVAILABLE");
 return {key,kind:cancellation?"cancellation" as const:"original" as const};
}

export function calculateYearSummary(
  receipts:ReadonlyArray<{payment_date:string;status:string;amount_agorot:number}>,
  expenses:ReadonlyArray<{expense_date:string;amount_agorot:number}>,
  year:number
){
  const active=receipts.filter(row=>row.status!=="cancelled"&&row.payment_date.startsWith(`${year}-`));
  const income=active.reduce((total,row)=>total+Number(row.amount_agorot||0),0);
  const spending=expenses.filter(row=>row.expense_date.startsWith(`${year}-`))
    .reduce((total,row)=>total+Number(row.amount_agorot||0),0);
  return {income,spending,balance:income-spending,receiptCount:active.length};
}
