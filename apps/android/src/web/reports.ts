import type {BusinessSnapshot} from "./readModel";

// Spreadsheet programs can execute leading formula characters, even within quoted CSV cells.
export function csvCell(value:unknown):string{
 const safe=String(value??"").replace(/^[\s\uFEFF]*[=+@\-\t\r]/,"'$&");
 return `"${safe.replaceAll('"','""')}"`;
}
export function csv(rows:ReadonlyArray<ReadonlyArray<unknown>>):string{
 return "\uFEFF"+rows.map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n";
}
export function annualReport(data:BusinessSnapshot,year:number){
 const receipts=data.receipts.filter(r=>r.status!=="cancelled"&&r.payment_date.startsWith(`${year}-`));
 const expenses=data.expenses.filter(e=>e.expense_date.startsWith(`${year}-`));
 return {
  turnover:receipts.reduce((sum,r)=>sum+r.amount_agorot,0),
  receipts:csv([["מספר קבלה","תאריך","לקוח","תיאור","סכום בש״ח"],...receipts.map(r=>[r.receipt_number,r.payment_date,r.client_name,r.description,(r.amount_agorot/100).toFixed(2)])]),
  expenses:csv([["תאריך","ספק","קטגוריה","סכום בש״ח"],...expenses.map(e=>[e.expense_date,e.supplier_name,e.category,(e.amount_agorot/100).toFixed(2)])])
 };
}
export function periodReport(data:BusinessSnapshot,year:number,period:1|2|3|4|5|6){
 const start=String(period*2-1).padStart(2,"0"),end=String(period*2).padStart(2,"0");
 const rows=data.receipts.filter(r=>r.status!=="cancelled"&&r.payment_date.slice(0,4)===String(year)
   &&r.payment_date.slice(5,7)>=start&&r.payment_date.slice(5,7)<=end);
 return {turnover:rows.reduce((sum,r)=>sum+r.amount_agorot,0),
  csv:csv([["מספר קבלה","תאריך","לקוח","תיאור","סכום בש״ח"],...rows.map(r=>[r.receipt_number,r.payment_date,r.client_name,r.description,(r.amount_agorot/100).toFixed(2)])])};
}
export function managementSummary(data:BusinessSnapshot,year:number){
 const receipts=data.receipts.filter(row=>row.payment_date.startsWith(`${year}-`));
 const expenses=data.expenses.filter(row=>row.expense_date.startsWith(`${year}-`));
 const months=Array.from({length:12},(_,index)=>({month:`${year}-${String(index+1).padStart(2,"0")}`,incomeAgorot:0,expensesAgorot:0,activeReceiptCount:0}));
 const byMonth=new Map(months.map(month=>[month.month,month]));
 const categories=new Map<string,number>();
 let incomeAgorot=0,expensesAgorot=0,activeReceiptCount=0,cancelledReceiptCount=0,missingExpenseAttachmentCount=0;
 for(const receipt of receipts){if(receipt.status==="cancelled"){cancelledReceiptCount++;continue}
  incomeAgorot+=receipt.amount_agorot;activeReceiptCount++;
  const month=byMonth.get(receipt.payment_date.slice(0,7));if(month){month.incomeAgorot+=receipt.amount_agorot;month.activeReceiptCount++}
 }
 for(const expense of expenses){expensesAgorot+=expense.amount_agorot;
  if(!expense.attachment_storage_key)missingExpenseAttachmentCount++;
  const month=byMonth.get(expense.expense_date.slice(0,7));if(month)month.expensesAgorot+=expense.amount_agorot;
  const category=expense.category?.trim()||"ללא קטגוריה";categories.set(category,(categories.get(category)??0)+expense.amount_agorot);
 }
 return {incomeAgorot,expensesAgorot,netAgorot:incomeAgorot-expensesAgorot,activeReceiptCount,cancelledReceiptCount,
  expenseCount:expenses.length,missingExpenseAttachmentCount,months,
  expensesByCategory:Array.from(categories,([category,amountAgorot])=>({category,amountAgorot})).sort((a,b)=>b.amountAgorot-a.amountAgorot)};
}
export function downloadCsv(filename:string,contents:string){
 const url=URL.createObjectURL(new Blob([contents],{type:"text/csv;charset=utf-8"}));
 const link=document.createElement("a");link.href=url;link.download=filename;link.click();
 setTimeout(()=>URL.revokeObjectURL(url),60_000);
}
