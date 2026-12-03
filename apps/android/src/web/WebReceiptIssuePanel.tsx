import React,{useMemo,useState} from "react";
import type {PaymentMethod} from "../domain/types";
import type {WebCustomer,WebReceipt} from "./readModel";
import {getReceiptPdfUrl} from "./readModel";
import {browserReceiptIssueFlow,browserReceiptIssueStore,type WebReceiptInput} from "./receiptIssuanceSupabase";

const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const blank=():WebReceiptInput=>({clientName:"",clientPhone:"",clientEmail:"",description:"",amount:"",paymentDate:today(),paymentMethod:"cash",referenceNumber:"",customerId:null});
function notice(e:unknown){
 const code=e instanceof Error?e.message:"";
 if(code==="RECEIPT_RESERVATION_READY_REENTER_DETAILS")return "המספר שהוקצה אומת. הזיני שוב את פרטי הקבלה כדי להמשיך עם אותו מספר.";
 if(code==="RECEIPT_ISSUE_UNCERTAIN")return "לא ניתן לקבוע אם הקבלה הונפקה. אין להנפיק קבלה נוספת לפני בדיקה והשלמת ההתאוששות.";
 if(code==="PDF_LINK_UNCERTAIN_RECHECK_RECEIPT")return "הקבלה הונפקה, אבל אימות קובץ ה־PDF לא הושלם. לחצי על שחזור; אין להנפיק שוב.";
 return "הפעולה לא הושלמה. בדקי את המצב במסך הזה לפני ניסיון נוסף; אין להפיק שוב אם הוקצה מספר.";
}

// The parent renders this only after a private test-business release gate.
export function WebReceiptIssuePanel({userId,businessId,customers,onSaved}:{userId:string;businessId:string;customers:WebCustomer[];onSaved:()=>Promise<void>}){
 const flow=useMemo(()=>browserReceiptIssueFlow(userId,businessId),[userId,businessId]);
 const store=useMemo(()=>browserReceiptIssueStore(localStorage,userId,businessId),[userId,businessId]);
 const [form,setForm]=useState<WebReceiptInput>(blank);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[ready,setReady]=useState<{url:string;number:number}|null>(null);
 const [issuedNumber,setIssuedNumber]=useState<number|null>(null);
 const [pending,setPending]=useState(()=>{try{return store.read()}catch{return null}});
 function update<K extends keyof WebReceiptInput>(key:K,value:WebReceiptInput[K]){setForm(previous=>({...previous,[key]:value}))}
 async function run(action:"start"|"resume"|"recover"){
  if(busy)return;
  if(action!=="recover"&&!window.confirm("הפקת קבלה מקצה מספר שאי אפשר למחוק. בדקי את פרטי הלקוח, התשלום והסכום לפני אישור."))return;
  setBusy(true);setError("");setReady(null);
  try{
   if(!navigator.locks?.request)throw new Error("BROWSER_LOCKS_UNAVAILABLE");
   const result=await navigator.locks.request(`mk-receipt-issue:${userId}:${businessId}`,{mode:"exclusive",ifAvailable:true},lock=>{
    if(!lock)throw new Error("RECEIPT_ISSUE_IN_PROGRESS");
    return action==="start"?flow.start(form):action==="resume"?flow.resume(form):flow.recover();
   });
   const {receipt,pdfKey}=result;
   setIssuedNumber(receipt.receiptNumber);setForm(blank());
   const row:WebReceipt={id:receipt.id,receipt_number:receipt.receiptNumber,payment_date:receipt.paymentDate,
    client_name:receipt.clientName,description:receipt.description,amount_agorot:receipt.amountAgorot,status:receipt.status,
    pdf_storage_key:pdfKey,cancellation_pdf_storage_key:null};
   try{const {url}=await getReceiptPdfUrl(businessId,row);setReady({url,number:receipt.receiptNumber})}
   catch{setError(`קבלה #${receipt.receiptNumber} הונפקה וה־PDF נשמר. אם הקישור לא נפתח, רענני את רשימת הקבלות.`)}
   try{await onSaved()}catch{setError(`קבלה #${receipt.receiptNumber} הונפקה וה־PDF נשמר. רענני את רשימת הקבלות.`)}
  }catch(e){setError(notice(e))}
  finally{try{setPending(store.read())}catch{setError("מצב הקבלה המקומי לא תקין. אל תפיקי קבלה נוספת לפני בדיקה.")}setBusy(false)}
 }
 return <section className="section web-receipt-issue" aria-label="הפקת קבלה" dir="rtl">
  <h3>הפקת קבלה</h3>
  <p className="small-note">המספור מתבצע בענן. אם פעולה נקטעת, השתמשי בשחזור לפני הפקה חדשה.</p>
  {pending?<div className="notice" role="status">יש קבלה בתהליך. אי אפשר להקצות מספר נוסף עד להתאוששות.
   <div className="actions"><button type="button" disabled={busy} onClick={()=>void run("recover")}>בדיקת המצב</button>
    {(pending.phase==="reserving"||pending.phase==="reserved")?<button type="button" disabled={busy} onClick={()=>void run("resume")}>המשך עם אותו מספר</button>:null}</div></div>:null}
  {ready?<a className="link-button" href={ready.url} target="_blank" rel="noopener noreferrer">פתיחת PDF קבלה #{ready.number}</a>:null}
  {issuedNumber!==null?<p role="status">קבלה #{issuedNumber} הונפקה ונשמרה בענן.</p>:null}
  {error?<p className="alert" role="alert">{error}</p>:null}
  <form onSubmit={e=>{e.preventDefault();void run(pending?"resume":"start")}}>
   <label>לקוח קיים <select value={form.customerId??""} onChange={e=>{
    const customer=customers.find(c=>c.id===e.target.value);
    setForm(previous=>({...previous,customerId:customer?.id??null,
     clientName:customer?.display_name??previous.clientName,clientPhone:customer?.phone??previous.clientPhone,
     clientEmail:customer?.email??previous.clientEmail}));
   }}><option value="">לקוח ללא כרטיס</option>{customers.map(c=><option key={c.id} value={c.id}>{c.display_name}</option>)}</select></label>
   <label>שם הלקוח <input required minLength={2} maxLength={160} value={form.clientName} onChange={e=>update("clientName",e.target.value)}/></label>
   <label>טלפון <input type="tel" value={form.clientPhone} onChange={e=>update("clientPhone",e.target.value)}/></label>
   <label>דוא״ל <input type="email" value={form.clientEmail} onChange={e=>update("clientEmail",e.target.value)}/></label>
   <label>תיאור התקבול <textarea required minLength={2} maxLength={2000} value={form.description} onChange={e=>update("description",e.target.value)}/></label>
   <label>סכום בש״ח <input type="text" inputMode="decimal" required value={form.amount} onChange={e=>update("amount",e.target.value)}/></label>
   <label>תאריך תשלום <input type="date" required value={form.paymentDate} onChange={e=>update("paymentDate",e.target.value)}/></label>
   <label>אמצעי תשלום <select value={form.paymentMethod} onChange={e=>update("paymentMethod",e.target.value as PaymentMethod)}>
    <option value="cash">מזומן</option><option value="bank_transfer">העברה בנקאית</option><option value="bit">ביט</option><option value="paybox">PayBox</option></select></label>
   <label>מספר אסמכתה (אם יש) <input value={form.referenceNumber} onChange={e=>update("referenceNumber",e.target.value)}/></label>
   <button type="submit" disabled={busy||!!pending&&pending.phase!=="reserving"&&pending.phase!=="reserved"}>{busy?"בודקים ושומרים…":pending?"המשך עם אותו מספר":"אישור והפקת קבלה"}</button>
  </form>
 </section>;
}
