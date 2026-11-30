export function belongsToBusiness(businessId:string,storageKey:string|null):boolean{
  return !!businessId && !!storageKey && storageKey.startsWith(`${businessId}/`)
    && !storageKey.split("/").some(part=>part===".."||part==="."||part==="");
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
