import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";
import {supabase} from "../lib/supabase";

type BackupTable="customers"|"expenses"|"receipts"|"students"|"student_guardians"|"student_groups"|"student_group_members"|"lesson_series"|"lessons"|"lesson_participants"|"lesson_reminders";

const tables:BackupTable[]=["customers","expenses","receipts","students","student_guardians","student_groups","student_group_members","lesson_series","lessons","lesson_participants","lesson_reminders"];

export type LocalBackupResult={fileName:string;uri:string;recordCount:number;createdAt:string};
export type LocalBackupInspection={valid:boolean;createdAt:string|null;recordCount:number;message:string;warnings:string[]};
export type LocalBackupRestoreResult={createdAt:string;restoredRecordCount:number;skippedRecordCount:number;tables:string[]};

type BackupPayload={format:"MK_RECEIPT_MOBILE_BACKUP";formatVersion:1;createdAt:string;businessId:string;business:Record<string,unknown>;data:Partial<Record<BackupTable,unknown[]>>;notes?:{attachmentsIncluded?:boolean;receiptPdfsIncluded?:boolean}};

async function readTable(table:BackupTable,businessId:string):Promise<unknown[]>{
 const rows:unknown[]=[];
 const pageSize=500;
 for(let start=0;;start+=pageSize){
  const query=supabase.from(table).select("*").eq("business_id",businessId);
  const ordered=table==="student_group_members"
   ? query.order("group_id").order("student_id")
   : query.order("id");
  const {data,error}=await ordered.range(start,start+pageSize-1);
  if(error)throw new Error(`LOCAL_BACKUP_${table.toUpperCase()}_FAILED:${error.message}`);
  const page=data??[];
  rows.push(...page);
  if(rows.length>10_000)throw new Error("LOCAL_BACKUP_TOO_LARGE");
  if(page.length<pageSize)return rows;
 }
}

function parsePayload(raw:string):BackupPayload{
 const payload=JSON.parse(raw) as BackupPayload;
 if(payload?.format!=="MK_RECEIPT_MOBILE_BACKUP"||payload?.formatVersion!==1||typeof payload.businessId!=="string"||!payload.data||typeof payload.data!=="object")throw new Error("LOCAL_BACKUP_INVALID_FORMAT");
 for(const table of tables){const rows=payload.data[table];if(rows!==undefined&&!Array.isArray(rows))throw new Error("LOCAL_BACKUP_INVALID_TABLE");}
 return payload;
}

// Receipts are immutable accounting records; authenticated clients may only
// read them. Verify the receipt inventory before any restore write. Missing
// numbered receipts require a controlled recovery process, never client upsert.
async function verifyBackedUpReceipts(businessId:string,rows:unknown[]):Promise<void>{
 const ids=rows.map(row=>(row as {id:string}).id);
 if(new Set(ids).size!==ids.length)throw new Error("LOCAL_BACKUP_DUPLICATE_RECEIPT");
 for(let start=0;start<ids.length;start+=100){
  const chunk=ids.slice(start,start+100);
  const {data,error}=await supabase.from("receipts").select("id").eq("business_id",businessId).in("id",chunk).order("id").range(0,chunk.length-1);
  if(error)throw new Error("LOCAL_BACKUP_RECEIPT_CHECK_FAILED");
  const present=new Set((data??[]).map(row=>row.id));
  if(chunk.some(id=>!present.has(id)))throw new Error("LOCAL_BACKUP_RECEIPTS_MISSING");
 }
}

async function pickPayload():Promise<BackupPayload|null>{
 const picked=await DocumentPicker.getDocumentAsync({type:["application/json","text/json"],copyToCacheDirectory:true,multiple:false});
 if(picked.canceled)return null;
 const asset=picked.assets?.[0];if(!asset?.uri)throw new Error("LOCAL_BACKUP_READ_FAILED");
 const raw=await FileSystem.readAsStringAsync(asset.uri,{encoding:FileSystem.EncodingType.UTF8});
 return parsePayload(raw);
}

export async function createAndShareLocalBackup(businessId:string):Promise<LocalBackupResult>{
 if(!businessId)throw new Error("LOCAL_BACKUP_BUSINESS_REQUIRED");
 const createdAt=new Date().toISOString();
 const [businessResult,...rows]=await Promise.all([
  supabase.from("businesses").select("*").eq("id",businessId).single(),
  ...tables.map(table=>readTable(table,businessId))
 ]);
 if(businessResult.error||!businessResult.data)throw new Error(`LOCAL_BACKUP_BUSINESS_FAILED:${businessResult.error?.message??"NOT_FOUND"}`);
 const data=Object.fromEntries(tables.map((table,index)=>[table,rows[index]]));
 const recordCount=rows.reduce((count,row)=>count+row.length,1);
 const payload={format:"MK_RECEIPT_MOBILE_BACKUP",formatVersion:1,createdAt,businessId,business:businessResult.data,data,notes:{attachmentsIncluded:false,receiptPdfsIncluded:false,restore:"This is an export-only local backup. Restore is deliberately not automatic."}};
 const fileName=`MK-Receipt-Pro-Mobile-Backup-${createdAt.slice(0,10)}.json`;
 const baseDirectory=FileSystem.documentDirectory;
 if(!baseDirectory)throw new Error("LOCAL_BACKUP_STORAGE_UNAVAILABLE");
 const uri=`${baseDirectory}${fileName}`;
 await FileSystem.writeAsStringAsync(uri,JSON.stringify(payload),{encoding:FileSystem.EncodingType.UTF8});
 const info=await FileSystem.getInfoAsync(uri);
 if(!info.exists||!info.size)throw new Error("LOCAL_BACKUP_WRITE_FAILED");
 if(!(await Sharing.isAvailableAsync()))throw new Error("LOCAL_BACKUP_SHARING_UNAVAILABLE");
 await Sharing.shareAsync(uri,{mimeType:"application/json",dialogTitle:"שמירת גיבוי MK Receipt Pro",UTI:"public.json"});
 return{fileName,uri,recordCount,createdAt};
}

export async function inspectPickedLocalBackup(businessId:string):Promise<LocalBackupInspection|null>{
 try{
  const payload=await pickPayload();if(!payload)return null;
  const rows=Object.values(payload.data).flatMap(value=>Array.isArray(value)?value:[]);
  const warnings:string[]=[];
  if(payload.businessId!==businessId)warnings.push("הגיבוי שייך לעסק אחר מהעסק המחובר כרגע.");
  if(!payload.business||typeof payload.business!=="object")warnings.push("חסרים פרטי העסק בתוך הגיבוי.");
  if(payload.notes?.attachmentsIncluded===false)warnings.push("קבצי PDF ואסמכתאות אינם כלולים בגיבוי הנתונים.");
  if((payload.data.receipts??[]).length)warnings.push("קבלות ממוספרות אינן משוחזרות ישירות מהגיבוי; לפני השחזור נבדק שהן קיימות בענן.");
  return{valid:true,createdAt:typeof payload.createdAt==="string"?payload.createdAt:null,recordCount:rows.length+1,message:"מבנה הגיבוי תקין לקריאה. לא בוצע שחזור או שינוי נתונים.",warnings};
 }catch{return{valid:false,createdAt:null,recordCount:0,message:"הקובץ אינו JSON תקין או שלא ניתן לקרוא אותו.",warnings:[]};}
}

export async function restorePickedLocalBackup(businessId:string):Promise<LocalBackupRestoreResult|null>{
 if(!businessId)throw new Error("LOCAL_BACKUP_BUSINESS_REQUIRED");
 const payload=await pickPayload();if(!payload)return null;
 if(payload.businessId!==businessId)throw new Error("LOCAL_BACKUP_DIFFERENT_BUSINESS");
 // Validate the entire file before the first write. A foreign row in a later
 // table must not leave earlier tables partially restored.
 const validated=new Map<BackupTable,unknown[]>();
 for(const table of tables){
  const rows=payload.data[table]??[];
  if(rows.length>10_000)throw new Error("LOCAL_BACKUP_TOO_LARGE");
  const safeRows=rows.filter((row:any)=>row&&typeof row==="object"&&row.business_id===businessId&&(
   table==="student_group_members"
    ? typeof row.group_id==="string"&&typeof row.student_id==="string"
    : typeof row.id==="string"
  ));
  if(safeRows.length!==rows.length)throw new Error("LOCAL_BACKUP_TENANT_MISMATCH");
  validated.set(table,safeRows);
 }
 // Never upsert a receipt, even an existing one: the database deliberately
 // denies direct writes. Run the inventory check before touching other tables.
 const backedUpReceipts=validated.get("receipts")??[];
 await verifyBackedUpReceipts(businessId,backedUpReceipts);
 let restoredRecordCount=0,skippedRecordCount=backedUpReceipts.length;const restoredTables:string[]=[];
 for(const table of tables){
  if(table==="receipts")continue;
  const safeRows=validated.get(table)??[];
  for(let offset=0;offset<safeRows.length;offset+=500){
   const chunk=safeRows.slice(offset,offset+500);
   const conflict=table==="student_group_members"?"group_id,student_id":"id";
   const {data,error}=await supabase.from(table).upsert(chunk,{onConflict:conflict,ignoreDuplicates:true})
    .select(table==="student_group_members"?"group_id,student_id":"id");
   if(error)throw new Error(`LOCAL_BACKUP_RESTORE_${table.toUpperCase()}_FAILED:${error.message}`);
   restoredRecordCount+=(data??[]).length;
   skippedRecordCount+=chunk.length-(data??[]).length;
  }
  if(safeRows.length)restoredTables.push(table);
 }
 return{createdAt:payload.createdAt,restoredRecordCount,skippedRecordCount,tables:restoredTables};
}
