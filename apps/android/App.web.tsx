import React,{useCallback,useEffect,useMemo,useRef,useState} from "react";
import type {User} from "@supabase/supabase-js";
import {supabase} from "./src/lib/supabase";
import {getExpenseAttachmentUrl,getReceiptPdfUrl,listMyBusinesses,readBusinessSnapshot,type BusinessSnapshot,type WebBusiness,type WebCustomer,type WebExpense,type WebReceipt} from "./src/web/readModel";
import {archiveWebCustomer,attachWebExpenseImage} from "./src/web/writeModel";
import {calculateYearSummary,selectReceiptPdfStorageKey} from "./src/web/accessPolicy";
import {filterReceiptHistory,receiptHistoryTotals,receiptYears,type ReceiptStatusFilter,type ReceiptYearFilter} from "./src/web/receiptHistory";
import {BackupPanel,CalendarPanel,CustomerForm,ExpenseForm,ReportsPanel,StudentPanel} from "./src/web/WebTools";
import "./src/web/mobile.css";

type Page="home"|"receipts"|"expenses"|"customers"|"students"|"calendar"|"reports"|"backup";
const empty:BusinessSnapshot={receipts:[],expenses:[],customers:[]};
const money=(agorot:number)=>new Intl.NumberFormat("he-IL",{style:"currency",currency:"ILS"}).format(agorot/100);
const date=(value:string)=>value?new Intl.DateTimeFormat("he-IL").format(new Date(`${value.slice(0,10)}T12:00:00`)):"";
const message=(error:unknown)=>{
  if(error instanceof Error&&error.message==="PDF_NOT_AVAILABLE")return "קובץ ה־PDF עדיין אינו זמין.";
  if(error instanceof Error&&error.message==="BUSINESS_ACCESS_DENIED")return "אין הרשאה לעסק שנבחר. יש להתחבר מחדש.";
  return "לא הצלחנו לטעון את הנתונים. בדקי את החיבור ונסי שוב.";
};

function SignIn(){
 const[email,setEmail]=useState("");const[password,setPassword]=useState("");
 const[busy,setBusy]=useState(false);const[error,setError]=useState("");
 async function submit(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();setBusy(true);setError("");
  try{const {error:authError}=await supabase.auth.signInWithPassword({email:email.trim().toLowerCase(),password});
    if(authError)throw authError;
  }catch{setError("פרטי ההתחברות לא אומתו. בדקי את כתובת האימייל והסיסמה.")}
  finally{setBusy(false)}
 }
 return <main className="web-login" dir="rtl"><div className="login-card">
  <div className="brand-icon" aria-hidden="true">MK</div>
  <p className="eyebrow">מפתחות להצלחה</p>
  <h1>MK Receipt Pro</h1><p>הנתונים העסקיים שלך גם מהטלפון.</p>
  <form onSubmit={submit}>
   <label htmlFor="email">כתובת אימייל</label><input id="email" type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/>
   <label htmlFor="password">סיסמה</label><input id="password" type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/>
   {error?<p className="alert" role="alert">{error}</p>:null}
   <button type="submit" disabled={busy}>{busy?"מתחברים…":"כניסה לחשבון"}</button>
  </form>
  <p className="small-note">הגישה לגרסת האינטרנט מיועדת כרגע לצפייה בלבד. קבלות חדשות מופקות בתוכנת Windows או באפליקציית Android.</p>
 </div></main>
}

export default function App(){
 const[user,setUser]=useState<User|null>(null);const[authLoading,setAuthLoading]=useState(true);
 const[businesses,setBusinesses]=useState<WebBusiness[]>([]);const[businessId,setBusinessId]=useState("");
 const[page,setPage]=useState<Page>("home");const[filter,setFilter]=useState("");
 const[receiptYear,setReceiptYear]=useState<ReceiptYearFilter>("all"),[receiptStatus,setReceiptStatus]=useState<ReceiptStatusFilter>("all");
 const[data,setData]=useState<BusinessSnapshot>(empty);const[loading,setLoading]=useState(false);
 const[snapshotBusiness,setSnapshotBusiness]=useState("");const requestId=useRef(0);
 const[error,setError]=useState("");const[pdfError,setPdfError]=useState("");
 const[editingCustomer,setEditingCustomer]=useState<WebCustomer|null>(null);
 const[attachmentBusy,setAttachmentBusy]=useState("");
 useEffect(()=>{
  let active=true;
  async function verify(){const {data:{user:verified}}=await supabase.auth.getUser();if(active){setUser(verified);setAuthLoading(false)}}
  void verify();
  const {data:{subscription}}=supabase.auth.onAuthStateChange(()=>{void verify()});
  return()=>{active=false;subscription.unsubscribe()};
 },[]);
 useEffect(()=>{
  let active=true;
  ++requestId.current;setBusinesses([]);setBusinessId("");setData(empty);setSnapshotBusiness("");setEditingCustomer(null);setError("");
  if(user)void listMyBusinesses().then(items=>{
    if(active){setBusinesses(items);setBusinessId(items[0]?.id??"");}
  }).catch(()=>{if(active)setError("לא ניתן לבדוק הרשאות לעסק. נסי שוב מאוחר יותר.")});
  return()=>{active=false};
 },[user?.id]);
 const refresh=useCallback(async()=>{
  if(!businessId)return;
  const request=++requestId.current;
  setLoading(true);setError("");
  try{const snapshot=await readBusinessSnapshot(businessId);if(request===requestId.current){setData(snapshot);setSnapshotBusiness(businessId)}}
  catch(e){if(request===requestId.current){setData(empty);setSnapshotBusiness("");setError(message(e))}}
  finally{if(request===requestId.current)setLoading(false)}
 },[businessId]);
 useEffect(()=>{
  let active=true;
  const request=++requestId.current;
  setData(empty);setSnapshotBusiness("");setEditingCustomer(null);setError("");
  if(businessId){setLoading(true);void readBusinessSnapshot(businessId)
    .then(snapshot=>{if(active&&request===requestId.current){setData(snapshot);setSnapshotBusiness(businessId)}})
    .catch(e=>{if(active&&request===requestId.current){setError(message(e));setData(empty)}})
    .finally(()=>{if(active&&request===requestId.current)setLoading(false)})}
  else setLoading(false);
  return()=>{active=false};
 },[businessId]);
 const visibleData=snapshotBusiness===businessId?data:empty;
 const selected=businesses.find(item=>item.id===businessId);
 const year=new Date().getFullYear();
 const totals=useMemo(()=>calculateYearSummary(visibleData.receipts,visibleData.expenses,year),[visibleData,year]);
 async function openAttachment(expense:WebExpense){
  setPdfError("");
  try{window.location.assign(await getExpenseAttachmentUrl(businessId,expense))}
  catch{setPdfError("לא הצלחנו לפתוח את האסמכתה. בדקי שהקובץ זמין ונסי שוב.")}
 }
 async function attachImage(expense:WebExpense,file:File){
  setAttachmentBusy(expense.id);setError("");
  try{await attachWebExpenseImage(businessId,expense.id,file);await refresh()}
  catch{setError("לא הצלחנו לצרף את התמונה. ההוצאה הקיימת לא נמחקה. בחרי תמונת JPG, PNG או WebP עד 9MB.")}
  finally{setAttachmentBusy("")}
 }
 async function archiveCustomer(customer:WebCustomer){
  if(!window.confirm(`להעביר את ${customer.display_name} לארכיון? קבלות קיימות לא ישתנו.`))return;
  setError("");
  try{await archiveWebCustomer(businessId,customer.id);if(editingCustomer?.id===customer.id)setEditingCustomer(null);await refresh()}
  catch{setError("לא הצלחנו להעביר את הלקוח לארכיון. נסי שוב.")}
 }
 if(authLoading)return <main className="web-loading" dir="rtl">בודקים את החיבור המאובטח…</main>;
 if(!user)return <SignIn/>;
 const search=filter.trim().toLocaleLowerCase("he-IL");
 const latestReceipts=filterReceiptHistory(visibleData.receipts,"","all","all");
 const years=receiptYears(visibleData.receipts);
 const receipts=filterReceiptHistory(visibleData.receipts,filter,receiptYear,receiptStatus);
 const receiptTotals=receiptHistoryTotals(receipts);
 const expenses=[...visibleData.expenses].sort((a,b)=>b.expense_date.localeCompare(a.expense_date))
   .filter(row=>!search||`${row.supplier_name} ${row.category}`.toLocaleLowerCase("he-IL").includes(search));
 const customers=[...visibleData.customers].sort((a,b)=>a.display_name.localeCompare(b.display_name,"he"))
   .filter(row=>!search||`${row.display_name} ${row.phone??""}`.toLocaleLowerCase("he-IL").includes(search));
 return <div className="web-shell" dir="rtl">
  <header className="web-header"><div><span className="eyebrow">MK Receipt Pro</span><h1>שלום, {selected?.name??"ברוכה הבאה"}</h1></div>
   <button className="text-button" onClick={()=>void supabase.auth.signOut({scope:"local"})}>התנתקות</button>
  </header>
  <main className="web-main">
   {businesses.length>1?<label className="business-switch">עסק פעיל <select value={businessId} onChange={e=>{setFilter("");setReceiptYear("all");setReceiptStatus("all");setBusinessId(e.target.value)}}>{businesses.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>:null}
   {!businesses.length?<div className="notice">לא נמצא עסק שמשויך לחשבון הזה.</div>:null}
   <div className="page-heading"><div><h2>{{home:"סקירה",receipts:"קבלות",expenses:"הוצאות",customers:"לקוחות",students:"תלמידים",calendar:"יומן",reports:"דוחות",backup:"גיבוי"}[page]}</h2><p>נתונים מעודכנים מהענן · {year}</p></div>
    <button className="refresh" disabled={loading||!businessId} onClick={()=>void refresh()}>{loading?"מעדכנים…":"רענון"}</button></div>
   {error?<p className="alert" role="alert">{error}</p>:null}
   {pdfError?<p className="alert" role="alert">{pdfError}</p>:null}
   <p className="preview-notice">אפשר לצפות בקבלות ולנהל לקוחות, הוצאות, תלמידים ושיעורים. הפקת קבלות וביטולן עדיין זמינים בתוכנה ובאפליקציית Android בלבד. הדוחות באתר הם קבצים לניהול העסק, ואינם הגשה לרשות המסים.</p>
   {page==="home"?<><div className="stat-grid">
    <article className="stat"><span>הכנסות השנה</span><strong>{money(totals.income)}</strong></article>
    <article className="stat"><span>הוצאות השנה</span><strong>{money(totals.spending)}</strong></article>
    <article className="stat"><span>הפרש</span><strong>{money(totals.balance)}</strong></article>
    <article className="stat"><span>קבלות פעילות השנה</span><strong>{totals.receiptCount}</strong></article>
   </div><section className="section"><div className="section-title"><h3>קבלות אחרונות</h3><button className="link-button" onClick={()=>{setFilter("");setPage("receipts")}}>הצגת הכול</button></div>
    {latestReceipts.slice(0,4).map(row=><ReceiptCard key={`${businessId}:${row.id}`} row={row} businessId={businessId}/>)}
    {!latestReceipts.length?<p className="empty">אין קבלות להצגה בעסק הנבחר.</p>:null}</section></>:null}
   {(["receipts","expenses","customers"] as Page[]).includes(page)?<div className="search-box"><label htmlFor="search">חיפוש</label><input id="search" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="חיפוש ברשימה"/></div>:null}
   {page==="receipts"?<><div className="receipt-filters">
    <label>שנה <select value={receiptYear} onChange={e=>setReceiptYear(e.target.value==="all"?"all":Number(e.target.value))}><option value="all">כל השנים</option>{years.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
    <label>מצב <select value={receiptStatus} onChange={e=>setReceiptStatus(e.target.value as ReceiptStatusFilter)}><option value="all">הכול</option><option value="active">פעילות</option><option value="cancelled">מבוטלות</option></select></label>
   </div><p className="receipt-summary" role="status">{receipts.length} קבלות מוצגות · {receiptTotals.activeCount} פעילות בסך {money(receiptTotals.activeAmountAgorot)} · {receiptTotals.cancelledCount} מבוטלות</p>
   <section className="section" aria-label="קבלות">{receipts.map(row=><ReceiptCard key={`${businessId}:${row.id}`} row={row} businessId={businessId}/>)}{!receipts.length?<p className="empty">לא נמצאו קבלות לפי הסינון שבחרת.</p>:null}</section></>:null}
   {page==="expenses"&&businessId?<ExpenseForm key={businessId} businessId={businessId} onSaved={refresh}/>:null}
   {page==="expenses"?<section className="section" aria-label="הוצאות">{expenses.map(row=><article className="list-card" key={row.id}><div><strong>{row.supplier_name}</strong><p>{row.category} · {date(row.expense_date)}</p><div className="actions">{row.attachment_storage_key?<button className="link-button" onClick={()=>void openAttachment(row)}>פתיחת אסמכתה</button>:<label className="attachment-picker">{attachmentBusy===row.id?"מצרפת…":"צירוף צילום"}<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={!!attachmentBusy} onChange={e=>{const file=e.target.files?.[0];if(file)void attachImage(row,file);e.currentTarget.value=""}}/></label>}</div></div><b>{money(row.amount_agorot)}</b></article>)}{!expenses.length?<p className="empty">לא נמצאו הוצאות.</p>:null}</section>:null}
   {page==="customers"&&businessId?<CustomerForm key={`${businessId}-${editingCustomer?.id??"new"}`} businessId={businessId} customer={editingCustomer} onSaved={refresh} onCancel={()=>setEditingCustomer(null)}/>:null}
   {page==="customers"?<section className="section" aria-label="לקוחות">{customers.map(row=><article className="list-card" key={row.id}><div><strong>{row.display_name}</strong>{row.phone?<p>{row.phone}</p>:null}{row.email?<p>{row.email}</p>:null}</div><div className="actions"><button className="link-button" onClick={()=>{setEditingCustomer(row);window.scrollTo({top:0,behavior:"smooth"})}}>עריכה</button><button className="link-button" onClick={()=>void archiveCustomer(row)}>ארכיון</button></div></article>)}{!customers.length?<p className="empty">לא נמצאו לקוחות.</p>:null}</section>:null}
   {page==="students"&&businessId?<StudentPanel key={businessId} businessId={businessId}/>:null}
   {page==="calendar"&&businessId?<CalendarPanel key={businessId} businessId={businessId}/>:null}
   {page==="reports"&&businessId?<ReportsPanel businessId={businessId} data={visibleData} loading={loading||snapshotBusiness!==businessId}/>:null}
   {page==="backup"&&businessId?<BackupPanel key={businessId} businessId={businessId}/>:null}
  </main>
  <nav className="mobile-nav" aria-label="ניווט ראשי">{([['home','ראשי'],['receipts','קבלות'],['expenses','הוצאות'],['customers','לקוחות'],['students','תלמידים'],['calendar','יומן'],['reports','דוחות'],['backup','גיבוי']] as const).map(([key,label])=><button key={key} aria-current={page===key?"page":undefined} onClick={()=>{setFilter("");setPage(key)}}>{label}</button>)}</nav>
 </div>;
}

function ReceiptCard({row,businessId}:{row:WebReceipt;businessId:string}){
 const[prepared,setPrepared]=useState<{url:string;kind:"original"|"cancellation"}|null>(null);
 const[busy,setBusy]=useState(false),[pdfError,setPdfError]=useState("");
 let available=true;
 try{selectReceiptPdfStorageKey(businessId,row)}catch{available=false}
 useEffect(()=>{
  if(!prepared)return;
  const timer=window.setTimeout(()=>setPrepared(null),240_000);
  return()=>window.clearTimeout(timer);
 },[prepared]);
 async function preparePdf(){
  setBusy(true);setPdfError("");setPrepared(null);
  try{setPrepared(await getReceiptPdfUrl(businessId,row))}
  catch(e){setPdfError(e instanceof Error&&e.message==="PDF_NOT_AVAILABLE"?"הקובץ אינו זמין בענן כרגע. נסי שוב מאוחר יותר.":message(e))}
  finally{setBusy(false)}
 }
 return <article className="list-card"><div><span className="receipt-number">קבלה #{row.receipt_number}</span><strong>{row.client_name}</strong><p>{date(row.payment_date)} · {row.description}</p>{row.status==="cancelled"?<small>מבוטלת</small>:null}{pdfError?<p className="alert" role="alert">{pdfError}</p>:null}</div><div className="receipt-action"><b>{money(row.amount_agorot)}</b>{!available?<small>PDF אינו זמין</small>:prepared?<a className="link-button" href={prepared.url} target="_blank" rel="noopener noreferrer">{row.status==="cancelled"&&prepared.kind==="original"?"פתיחת הקבלה המקורית (מבוטלת)":"פתיחת PDF מוכן"}</a>:<button className="link-button" disabled={busy} onClick={()=>void preparePdf()}>{busy?"מכינים קישור…":"הכנת קישור PDF"}</button>}</div></article>;
}
