import React,{useCallback,useEffect,useRef,useState} from "react";
import {validDate} from "../securityValidation";
import {archiveCloudStudent,listCloudStudents,saveCloudStudent,type CloudStudent} from "../data/supabase/StudentCloudRepository";
import {archiveCloudStudentGroup,listCloudStudentGroups,saveCloudStudentGroup,type CloudStudentGroup} from "../data/supabase/GroupCloudRepository";
import {createCloudGroupLessonSeries,createCloudLessonSeries,listCloudLessonCalendar,saveCloudLessonNotes,type CloudLessonItem} from "../data/supabase/LessonCloudRepository";
import {assertBusinessAccess,addWebCustomer,addWebExpense,editWebCustomer,editWebExpense,parseNonnegativeAgorot,parsePositiveAgorot,setWebAttendance} from "./writeModel";
import {annualReport,downloadCsv,managementSummary,periodReport} from "./reports";
import {downloadBusinessBackup,inspectBusinessBackupFile} from "./backup.web";
import {downloadLessonCalendarIcs} from "./calendarIcs";
import {attendanceOptions,normalizeLessonDetails} from "./lessonDetails";
import type {BusinessSnapshot,WebCustomer,WebExpense} from "./readModel";

const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const money=(agorot:number)=>new Intl.NumberFormat("he-IL",{style:"currency",currency:"ILS"}).format(agorot/100);
const errorText=(error:unknown)=>error instanceof Error&&error.message==="BUSINESS_ACCESS_DENIED"?"אין הרשאה לעסק הזה. יש להיכנס מחדש.":"לא הצלחנו לשמור. בדקי את הנתונים ונסי שוב.";
const field=(label:string,element:React.ReactNode)=><label className="field"><span>{label}</span>{element}</label>;

export function CustomerForm({businessId,customer,onSaved,onCancel}:{businessId:string;customer:WebCustomer|null;onSaved:()=>Promise<void>;onCancel:()=>void}){
 const[name,setName]=useState(customer?.display_name??""),[phone,setPhone]=useState(customer?.phone??""),[email,setEmail]=useState(customer?.email??"");
 const[busy,setBusy]=useState(false),[error,setError]=useState(""),[ok,setOk]=useState("");
 async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError("");setOk("");
  try{if(customer)await editWebCustomer(businessId,customer.id,{name,phone,email});else await addWebCustomer(businessId,{name,phone,email});
   await onSaved();if(customer)onCancel();else{setName("");setPhone("");setEmail("");setOk("הלקוח נשמר בהצלחה.")}}
  catch(e){setError(errorText(e))}finally{setBusy(false)}
 }
 return <form className="editor" onSubmit={e=>void save(e)}><h3>{customer?"עריכת לקוח":"לקוח חדש"}</h3>
  {field("שם",<input required maxLength={160} value={name} onChange={e=>setName(e.target.value)}/>)}
  {field("טלפון",<input type="tel" maxLength={20} value={phone} onChange={e=>setPhone(e.target.value)}/>)}
  {field("אימייל",<input type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/>)}
  {error?<p className="alert" role="alert">{error}</p>:null}{ok?<p role="status">{ok}</p>:null}
  <div className="actions"><button className="primary-button" disabled={busy||!businessId}>{busy?"שומרת…":"שמירת לקוח"}</button>{customer?<button type="button" onClick={onCancel}>ביטול עריכה</button>:null}</div></form>;
}

export function ExpenseForm({businessId,expense,onSaved,onCancel}:{businessId:string;expense:WebExpense|null;onSaved:()=>Promise<void>;onCancel:()=>void}){
 const[date,setDate]=useState(expense?.expense_date??today()),[supplier,setSupplier]=useState(expense?.supplier_name??""),[amount,setAmount]=useState(expense?String(expense.amount_agorot/100):""),[category,setCategory]=useState(expense?.category??"אחר"),[notes,setNotes]=useState(expense?.notes??"");
 const[busy,setBusy]=useState(false),[error,setError]=useState(""),[ok,setOk]=useState("");
 async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError("");setOk("");
  try{
   if(expense){await editWebExpense(businessId,expense,{date,supplier,amount,category,notes});await onSaved();onCancel()}
   else{await addWebExpense(businessId,{date,supplier,amount,category,notes});setSupplier("");setAmount("");setNotes("");await onSaved();setOk("ההוצאה נשמרה בהצלחה.")}
  }catch(e){setError(e instanceof Error&&e.message==="EXPENSE_CHANGED"?"ההוצאה השתנתה מאז פתחת אותה. רענני את העמוד לפני עריכה נוספת.":errorText(e))}finally{setBusy(false)}
 }
 return <form className="editor" onSubmit={e=>void save(e)}><h3>{expense?"עריכת הוצאה":"הוצאה חדשה"}</h3>
  {field("תאריך",<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/>)}
  {field("ספק",<input required maxLength={160} value={supplier} onChange={e=>setSupplier(e.target.value)}/>)}
  {field("סכום בש״ח",<input type="text" inputMode="decimal" required placeholder="120.00" value={amount} onChange={e=>setAmount(e.target.value)}/>)}
  {field("קטגוריה",<input required maxLength={80} value={category} onChange={e=>setCategory(e.target.value)}/>)}
  {field("הערות",<textarea maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)}/>)}
  <p className="small-note">{expense?"עריכת הפרטים שומרת את האסמכתה המצורפת. אפשר לצפות בה מכרטיס ההוצאה.":"אפשר לצרף צילום להוצאה לאחר שמירתה. שמירת הוצאה אינה יוצרת קבלה."}</p>
  {error?<p className="alert" role="alert">{error}</p>:null}{ok?<p role="status">{ok}</p>:null}
  <div className="actions"><button className="primary-button" disabled={busy||!businessId}>{busy?"שומרת…":expense?"שמירת שינויים":"שמירת הוצאה"}</button>{expense?<button type="button" disabled={busy} onClick={onCancel}>ביטול עריכה</button>:null}</div></form>;
}

export function StudentPanel({businessId}:{businessId:string}){
 const[students,setStudents]=useState<CloudStudent[]>([]),[name,setName]=useState(""),[grade,setGrade]=useState(""),[phone,setPhone]=useState(""),[guardian,setGuardian]=useState(""),[price,setPrice]=useState("");
 const[editing,setEditing]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[ok,setOk]=useState("");
 const load=useCallback(async()=>{await assertBusinessAccess(businessId);setStudents(await listCloudStudents(businessId))},[businessId]);
 useEffect(()=>{let active=true;setStudents([]);setError("");void load().then(()=>{}).catch(()=>{if(active)setError("לא הצלחנו לטעון תלמידים.")});return()=>{active=false}},[load]);
 function clear(){setEditing(null);setName("");setGrade("");setPhone("");setGuardian("");setPrice("")}
 async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError("");setOk("");
  try{await assertBusinessAccess(businessId);const previous=students.find(s=>s.id===editing);
   await saveCloudStudent(businessId,{id:editing??undefined,displayName:name,schoolGrade:grade,phone,guardianName:guardian,defaultPriceAgorot:price?parseNonnegativeAgorot(price):0,
    email:previous?.email??"",schoolName:previous?.schoolName??"",focusNotes:previous?.focusNotes??"",reminderEnabled:previous?.reminderEnabled??false,
    guardianRelationship:previous?.primaryGuardian?.relationship??"",guardianPhone:previous?.primaryGuardian?.phone??"",guardianEmail:previous?.primaryGuardian?.email??"",guardianReceivesReminders:previous?.primaryGuardian?.receivesReminders??false});
   clear();await load();setOk("פרטי התלמיד נשמרו.")}
  catch(e){setError(errorText(e))}finally{setBusy(false)}
 }
 function edit(student:CloudStudent){setEditing(student.id);setName(student.displayName);setGrade(student.schoolGrade??"");setPhone(student.phone??"");setGuardian(student.primaryGuardian?.displayName??"");setPrice(student.defaultPriceAgorot?String(student.defaultPriceAgorot/100):"");window.scrollTo({top:0,behavior:"smooth"})}
 async function archive(student:CloudStudent){if(!window.confirm(`להעביר את ${student.displayName} לארכיון?`))return;
  setBusy(true);setError("");try{await assertBusinessAccess(businessId);await archiveCloudStudent(businessId,student.id);if(editing===student.id)clear();await load();setOk("התלמיד הועבר לארכיון.")}
  catch(e){setError(errorText(e))}finally{setBusy(false)}
 }
 return <><form className="editor" onSubmit={e=>void save(e)}><h3>{editing?"עריכת תלמיד":"תלמיד חדש"}</h3>
  {field("שם התלמיד",<input required maxLength={160} value={name} onChange={e=>setName(e.target.value)}/>)}
  {field("כיתה",<input maxLength={80} value={grade} onChange={e=>setGrade(e.target.value)}/>)}
  {field("טלפון",<input type="tel" maxLength={20} value={phone} onChange={e=>setPhone(e.target.value)}/>)}
  {field("שם הורה",<input maxLength={160} value={guardian} onChange={e=>setGuardian(e.target.value)}/>)}
  {field("מחיר ברירת מחדל בש״ח",<input type="text" inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)}/>)}
  {error?<p className="alert" role="alert">{error}</p>:null}{ok?<p role="status">{ok}</p>:null}
  <div className="actions"><button className="primary-button" disabled={busy||!businessId}>{busy?"שומרת…":"שמירה"}</button>{editing?<button type="button" onClick={clear}>ביטול עריכה</button>:null}</div>
 </form><section className="section"><h3>תלמידים פעילים</h3>{students.map(student=><article className="list-card" key={student.id}><div><strong>{student.displayName}</strong><p>{student.schoolGrade??""} {student.primaryGuardian?.displayName??""}</p></div><div className="actions"><button className="link-button" onClick={()=>edit(student)}>עריכה</button><button className="link-button" disabled={busy} onClick={()=>void archive(student)}>ארכיון</button></div></article>)}{!students.length?<p className="empty">אין תלמידים להצגה.</p>:null}</section><GroupPanel businessId={businessId} students={students}/></>;
}

function GroupPanel({businessId,students}:{businessId:string;students:CloudStudent[]}){
 const[groups,setGroups]=useState<CloudStudentGroup[]>([]),[name,setName]=useState(""),[members,setMembers]=useState<string[]>([]);
 const[editing,setEditing]=useState<string|null>(null);
 const[busy,setBusy]=useState(false),[error,setError]=useState(""),[ok,setOk]=useState("");
 const load=useCallback(async()=>{await assertBusinessAccess(businessId);setGroups(await listCloudStudentGroups(businessId))},[businessId]);
 useEffect(()=>{void load().catch(()=>setError("לא הצלחנו לטעון את הקבוצות."))},[load]);
 async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError("");setOk("");
  try{await assertBusinessAccess(businessId);await saveCloudStudentGroup(businessId,{id:editing??undefined,name,studentIds:members});setName("");setMembers([]);setEditing(null);await load();setOk("הקבוצה נשמרה.")}
  catch(e){setError(errorText(e))}finally{setBusy(false)}
 }
 function edit(group:CloudStudentGroup){setEditing(group.id);setName(group.name);setMembers(group.memberIds);window.scrollTo({top:0,behavior:"smooth"})}
 async function archive(group:CloudStudentGroup){if(!window.confirm(`להעביר את הקבוצה ${group.name} לארכיון?`))return;setBusy(true);setError("");
  try{await assertBusinessAccess(businessId);await archiveCloudStudentGroup(businessId,group.id);if(editing===group.id){setEditing(null);setName("");setMembers([])}await load();setOk("הקבוצה הועברה לארכיון.")}
  catch(e){setError(errorText(e))}finally{setBusy(false)}
 }
 return <><form className="editor" onSubmit={e=>void save(e)}><h3>{editing?"עריכת קבוצה":"קבוצה חדשה"}</h3>
  {field("שם הקבוצה",<input required maxLength={160} value={name} onChange={e=>setName(e.target.value)}/>)}
  <fieldset className="member-list"><legend>בחירת תלמידים</legend>{students.map(s=><label key={s.id}><input type="checkbox" checked={members.includes(s.id)} onChange={e=>setMembers(previous=>e.target.checked?[...previous,s.id]:previous.filter(id=>id!==s.id))}/>{s.displayName}</label>)}</fieldset>
  {error?<p className="alert" role="alert">{error}</p>:null}{ok?<p role="status">{ok}</p>:null}
  <div className="actions"><button className="primary-button" disabled={busy||!members.length}>שמירת קבוצה</button>{editing?<button type="button" onClick={()=>{setEditing(null);setName("");setMembers([])}}>ביטול עריכה</button>:null}</div></form>
  <section className="section"><h3>קבוצות פעילות</h3>{groups.map(group=><article className="list-card" key={group.id}><div><strong>{group.name}</strong><p>{group.members.map(s=>s.displayName).join(" · ")}</p></div><div className="actions"><button className="link-button" disabled={busy} onClick={()=>edit(group)}>עריכה</button><button className="link-button" disabled={busy} onClick={()=>void archive(group)}>ארכיון</button></div></article>)}{!groups.length?<p className="empty">אין קבוצות להצגה.</p>:null}</section></>;
}

export function CalendarPanel({businessId}:{businessId:string}){
 const[items,setItems]=useState<CloudLessonItem[]>([]),[from,setFrom]=useState(today()),[name,setName]=useState(""),[studentId,setStudentId]=useState(""),[students,setStudents]=useState<CloudStudent[]>([]),[groups,setGroups]=useState<CloudStudentGroup[]>([]);
 const[groupId,setGroupId]=useState(""),[kind,setKind]=useState<"individual"|"group">("individual"),[repeat,setRepeat]=useState<"once"|"weekly"|"biweekly">("once"),[endDate,setEndDate]=useState("");
 const[startsOn,setStartsOn]=useState(today()),[time,setTime]=useState("16:30"),[price,setPrice]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[ok,setOk]=useState("");
 const[includeNames,setIncludeNames]=useState(false),[calendarMessage,setCalendarMessage]=useState("");
 const[editingLesson,setEditingLesson]=useState<string|null>(null),[editingParticipant,setEditingParticipant]=useState<string|null>(null),[summaryDraft,setSummaryDraft]=useState(""),[homeworkDraft,setHomeworkDraft]=useState(""),[notesMessage,setNotesMessage]=useState("");
 const requestId=useRef(0);
 const scopeRef=useRef("");scopeRef.current=`${businessId}:${from}`;
 const load=useCallback(async()=>{const scope=`${businessId}:${from}`;if(scope!==scopeRef.current)return;
  const request=++requestId.current;await assertBusinessAccess(businessId);const start=new Date(`${from}T00:00:00`);const end=new Date(start);end.setDate(end.getDate()+35);
  const [calendar,people,cloudGroups]=await Promise.all([listCloudLessonCalendar(businessId,start.toISOString(),end.toISOString()),listCloudStudents(businessId),listCloudStudentGroups(businessId)]);
  if(request===requestId.current&&scope===scopeRef.current){setItems(calendar);setStudents(people);setGroups(cloudGroups)}
 },[businessId,from]);
 useEffect(()=>{let active=true;setItems([]);setStudents([]);setGroups([]);setEditingLesson(null);setEditingParticipant(null);setNotesMessage("");setError("");
  if(validDate(from))void load().catch(()=>{if(active)setError("לא הצלחנו לטעון את היומן.")});
  return()=>{active=false;requestId.current++}
 },[load,from]);
 async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError("");setOk("");
  try{if(!validDate(startsOn)||(kind==="group"?!groups.some(g=>g.id===groupId):!students.some(s=>s.id===studentId))||name.trim().length<2||name.trim().length>160||
    (repeat!=="once"&&(!validDate(endDate)||endDate<startsOn)))throw new Error("INVALID_INPUT");await assertBusinessAccess(businessId);
   const input={title:name,startsOn,localStartTime:time,durationMinutes:60,recurrenceIntervalWeeks:repeat==="biweekly"?2:1,
    endsOn:repeat==="once"?startsOn:endDate,defaultPriceAgorot:price?parseNonnegativeAgorot(price):0,parentReminderMinutes:0,studentReminderMinutes:0};
   if(kind==="group")await createCloudGroupLessonSeries(businessId,{...input,groupId});else await createCloudLessonSeries(businessId,{...input,studentId});
   setName("");await load();setOk("השיעור או סדרת השיעורים נשמרו. שיעורים עתידיים יוצגו לפי טווח התאריכים שנבחר.")}
  catch(e){setError(errorText(e))}finally{setBusy(false)}
 }
 async function mark(item:CloudLessonItem,attendance:string){
  if((attendance==="cancelled"||attendance==="late_cancelled")&&!window.confirm(item.payment==="paid"?"השיעור מסומן כשולם. שינוי הנוכחות לא יבטל תשלום או קבלה. לשמור את שינוי הנוכחות?":"לסמן את השיעור כמבוטל?"))return;
  setBusy(true);setError("");
  try{await setWebAttendance(businessId,item.participantId,item.lessonId,attendance);await load()}
  catch(e){setError(errorText(e))}finally{setBusy(false)}
 }
 function editNotes(item:CloudLessonItem){setEditingLesson(item.lessonId);setEditingParticipant(item.participantId);setSummaryDraft(item.summary??"");setHomeworkDraft(item.homework??"");setNotesMessage("");setError("")}
 async function saveNotes(event:React.FormEvent){event.preventDefault();setBusy(true);setError("");
  try{if(!editingLesson||!items.some(item=>item.lessonId===editingLesson))throw new Error("LESSON_NOT_FOUND");
   const details=normalizeLessonDetails(summaryDraft,homeworkDraft);await assertBusinessAccess(businessId);
   await saveCloudLessonNotes(businessId,editingLesson,details.summary,details.homework);await load();setEditingLesson(null);setEditingParticipant(null);setNotesMessage("סיכום השיעור ושיעורי הבית נשמרו.")}
  catch(e){setError(e instanceof Error&&e.message==="LESSON_NOTES_TOO_LONG"?"סיכום ושיעורי בית מוגבלים ל־2,000 תווים כל אחד.":errorText(e))}finally{setBusy(false)}
 }
 async function exportCalendar(){setError("");setCalendarMessage("");setBusy(true);
  try{await assertBusinessAccess(businessId);const start=new Date(`${from}T00:00:00`),end=new Date(start);end.setDate(end.getDate()+35);
   const fresh=await listCloudLessonCalendar(businessId,start.toISOString(),end.toISOString());
   const count=downloadLessonCalendarIcs(businessId,fresh,includeNames);setCalendarMessage(`נשמר קובץ עם ${count} שיעורים. כדי לקבל תזכורת כשהאתר סגור, יש לייבא אותו ליומן ולהפעיל התראות במכשיר.`)}
  catch(e){setError(e instanceof Error&&e.message==="CALENDAR_EMPTY"?"אין שיעורים עתידיים בטווח המוצג לייצוא.":"לא הצלחנו לייצא את היומן. בדקי את ההרשאה ונסי שוב.")}
  finally{setBusy(false)}
 }
 return <><div className="editor"><h3>יומן שיעורים</h3>{field("הצגת שיעורים מתאריך",<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/>)}<p>השיעורים מוצגים לטווח של 35 ימים.</p>
  <label className="privacy-toggle"><input type="checkbox" checked={includeNames} onChange={e=>setIncludeNames(e.target.checked)}/>לכלול שמות ותיאורים בקובץ היומן</label>
  <p className="small-note">ברירת המחדל היא כותרות כלליות ללא שמות תלמידים. הקובץ כולל שיעורים עתידיים בטווח המוצג ותזכורת שעה לפני כל שיעור. זהו ייצוא חד פעמי; אחרי שינוי ביומן יש לייצא ולייבא מחדש.</p>
  <button disabled={busy||!items.length} onClick={()=>void exportCalendar()}>הורדת קובץ ליומן (.ics)</button>{calendarMessage?<p role="status">{calendarMessage}</p>:null}</div>
  <form className="editor" onSubmit={e=>void save(e)}><h3>קביעת שיעור</h3>
   {field("סוג שיעור",<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="individual">פרטני</option><option value="group">קבוצתי</option></select>)}
   {kind==="individual"?field("תלמיד",<select required value={studentId} onChange={e=>setStudentId(e.target.value)}><option value="">בחרי תלמיד</option>{students.map(student=><option key={student.id} value={student.id}>{student.displayName}</option>)}</select>):field("קבוצה",<select required value={groupId} onChange={e=>setGroupId(e.target.value)}><option value="">בחרי קבוצה</option>{groups.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</select>)}
   {field("נושא",<input required maxLength={160} value={name} onChange={e=>setName(e.target.value)}/>)}
   {field("תאריך",<input type="date" required value={startsOn} onChange={e=>setStartsOn(e.target.value)}/>)}
   {field("שעה",<input type="time" required value={time} onChange={e=>setTime(e.target.value)}/>)}
   {field("מחיר בש״ח",<input type="text" inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)}/>)}
   {field("תדירות",<select value={repeat} onChange={e=>setRepeat(e.target.value as typeof repeat)}><option value="once">פעם אחת</option><option value="weekly">כל שבוע</option><option value="biweekly">כל שבועיים</option></select>)}
   {repeat!=="once"?field("עד תאריך",<input type="date" min={startsOn} required value={endDate} onChange={e=>setEndDate(e.target.value)}/>):null}
   <p className="small-note">לסדרה חוזרת יש עד 26 מפגשים. לא נשלחת תזכורת ולא נוצרת קבלה אוטומטית.</p>
   {ok?<p role="status">{ok}</p>:null}
   <button className="primary-button" disabled={busy||!businessId}>קביעת שיעור</button></form>
  {error?<p className="alert" role="alert">{error}</p>:null}{notesMessage?<p role="status">{notesMessage}</p>:null}
  <section className="section"><h3>שיעורים ביומן</h3><p className="small-note">שינוי נוכחות אינו משנה את מצב התשלום או קבלה קיימת. סיכום ושיעורי בית של שיעור קבוצתי משותפים לכל משתתפיו.</p>
   {items.map(item=><article className="list-card lesson-card" key={item.participantId}>
    <div className="lesson-row"><div><strong>{item.studentName} · {item.title}</strong><p>{new Intl.DateTimeFormat("he-IL",{dateStyle:"medium",timeStyle:"short"}).format(new Date(item.startsAt))} · {money(item.amountAgorot)}</p>
     {item.summary?<p>סיכום: {item.summary}</p>:null}{item.homework?<p>שיעורי בית: {item.homework}</p>:null}</div>
     <div className="lesson-actions"><label className="field">נוכחות<select aria-label={`נוכחות ${item.studentName}`} value={item.attendance} disabled={busy} onChange={e=>void mark(item,e.target.value)}>
      {attendanceOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <button className="link-button" type="button" disabled={busy} onClick={()=>editNotes(item)}>עריכת סיכום ושיעורי בית</button></div></div>
    {editingParticipant===item.participantId?<form className="lesson-notes" onSubmit={e=>void saveNotes(e)}>
     {field("סיכום השיעור",<textarea maxLength={2000} value={summaryDraft} onChange={e=>setSummaryDraft(e.target.value)}/>)}
     {field("שיעורי בית",<textarea maxLength={2000} value={homeworkDraft} onChange={e=>setHomeworkDraft(e.target.value)}/>)}
     <div className="actions"><button className="primary-button" disabled={busy}>שמירת פרטי השיעור</button><button type="button" disabled={busy} onClick={()=>{setEditingLesson(null);setEditingParticipant(null)}}>ביטול</button></div></form>:null}
   </article>)}{!items.length?<p className="empty">אין שיעורים בטווח הזה.</p>:null}</section>
 </>;
}

export function ReportsPanel({businessId,data,loading}:{businessId:string;data:BusinessSnapshot;loading:boolean}){
 const[year,setYear]=useState(new Date().getFullYear()),[period,setPeriod]=useState<1|2|3|4|5|6>(1);
 const annual=annualReport(data,year),bimonthly=periodReport(data,year,period);
 return <><div className="editor">{field("שנה",<input type="number" min="2000" max="2100" value={year} onChange={e=>setYear(Number(e.target.value))}/>)}</div>
  {loading?<p role="status">טוען את נתוני העסק…</p>:<ManagementOverview data={data} year={year}/>}<section className="editor"><h3>דוחות לניהול העסק</h3><p>הקבצים נשמרים במכשיר שלך. זהו ייצוא נתונים לבדיקה, לא הגשה לרשות המסים.</p>
  <p>מחזור הכנסות בשנה: <strong>{money(annual.turnover)}</strong> (ללא הפחתת הוצאות)</p>
  <div className="actions"><button disabled={loading||!businessId} onClick={()=>downloadCsv(`receipts-${year}.csv`,annual.receipts)}>הורדת הכנסות</button><button disabled={loading||!businessId} onClick={()=>downloadCsv(`expenses-${year}.csv`,annual.expenses)}>הורדת הוצאות</button></div>
  {field("תקופה דו חודשית",<select value={period} onChange={e=>setPeriod(Number(e.target.value) as typeof period)}>{[1,2,3,4,5,6].map(p=><option value={p} key={p}>{p*2-1}–{p*2}</option>)}</select>)}
  <p>מחזור בתקופה: <strong>{money(bimonthly.turnover)}</strong></p>
  <button disabled={loading||!businessId} onClick={()=>downloadCsv(`receipts-${year}-period-${period}.csv`,bimonthly.csv)}>הורדת פירוט לתקופה</button>
 </section></>;
}

function ManagementOverview({data,year}:{data:BusinessSnapshot;year:number}){
 const report=managementSummary(data,year);
 return <section className="editor"><h3>סיכום ניהולי לשנה</h3>
  <p className="small-note">לצורכי ניהול בלבד. יתרה מחושבת כהכנסות פחות הוצאות ואינה רווח לצורכי מס. קבלות מבוטלות אינן נספרות בהכנסות.</p>
  <div className="stat-grid"><div className="stat"><span>הכנסות</span><strong>{money(report.incomeAgorot)}</strong><small>{report.activeReceiptCount} קבלות פעילות</small></div>
   <div className="stat"><span>הוצאות</span><strong>{money(report.expensesAgorot)}</strong><small>{report.expenseCount} הוצאות</small></div>
   <div className="stat"><span>יתרה ניהולית</span><strong>{money(report.netAgorot)}</strong></div>
   <div className="stat"><span>בדיקת מסמכים</span><strong>{report.missingExpenseAttachmentCount} ללא צרופה</strong><small>{report.cancelledReceiptCount} קבלות מבוטלות</small></div></div>
  <details className="report-details"><summary>הכנסות והוצאות לפי חודש</summary><div className="report-scroll"><table><thead><tr><th scope="col">חודש</th><th scope="col">הכנסות</th><th scope="col">הוצאות</th><th scope="col">קבלות פעילות</th></tr></thead>
   <tbody>{report.months.map(month=><tr key={month.month}><th scope="row">{month.month}</th><td>{money(month.incomeAgorot)}</td><td>{money(month.expensesAgorot)}</td><td>{month.activeReceiptCount}</td></tr>)}</tbody></table></div></details>
  <details className="report-details"><summary>הוצאות לפי קטגוריה</summary>{report.expensesByCategory.length?<div className="report-scroll"><table><thead><tr><th scope="col">קטגוריה</th><th scope="col">סכום</th></tr></thead><tbody>{report.expensesByCategory.map(item=><tr key={item.category}><th scope="row">{item.category}</th><td>{money(item.amountAgorot)}</td></tr>)}</tbody></table></div>:<p>אין הוצאות בשנה שנבחרה.</p>}</details>
 </section>;
}

export function BackupPanel({businessId}:{businessId:string}){
 const[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 async function download(){setBusy(true);setError("");setMessage("");
  try{const count=await downloadBusinessBackup(businessId);setMessage(`הגיבוי הורד למכשיר: ${count} רשומות. שמרי אותו במקום פרטי.`)}
  catch(e){setError(e instanceof Error&&e.message==="BACKUP_TOO_LARGE"?"הגיבוי גדול מדי להורדה באתר. נסי דרך האפליקציה.":"לא הצלחנו להכין את הגיבוי. בדקי את החיבור וההרשאה לעסק.")}
  finally{setBusy(false)}
 }
 async function inspect(file:File){setBusy(true);setError("");setMessage("");
  try{const result=await inspectBusinessBackupFile(file,businessId);setMessage(`מזהה העסק בקובץ תואם לעסק הנבחר, ונספרו ${result.recordCount} רשומות${result.createdAt?` · תאריך הרשום בקובץ: ${result.createdAt.slice(0,10)}`:""}. לא אומתו מקור הקובץ או שלמותו, ולא בוצע שחזור. קובצי PDF ותמונות אינם חלק מגיבוי הנתונים.`)}
  catch(e){setError(e instanceof Error&&e.message==="DIFFERENT_BUSINESS"?"קובץ הגיבוי שייך לעסק אחר. לא בוצע שחזור.":"קובץ הגיבוי אינו תקין או גדול מדי לקריאה. לא בוצע שחזור.")}
  finally{setBusy(false)}
 }
 return <section className="editor"><h3>גיבוי נתוני העסק</h3>
  <p>אפשר להוריד קובץ JSON עם נתוני העסק המחובר, ללא קובצי PDF ותמונות. הקובץ עשוי לכלול פרטי לקוחות ותלמידים; שמרי אותו במכשיר פרטי. הפעולה אינה משנה נתונים בענן.</p>
  <button className="primary-button" disabled={busy||!businessId} onClick={()=>void download()}>{busy?"מעבדת…":"הורדת גיבוי"}</button>
  {field("בדיקת קובץ גיבוי (ללא שחזור)",<input type="file" accept=".json,application/json" disabled={busy||!businessId} onChange={e=>{const file=e.target.files?.[0];if(file)void inspect(file);e.currentTarget.value=""}}/>)}
  {message?<p role="status">{message}</p>:null}{error?<p className="alert" role="alert">{error}</p>:null}
 </section>;
}
