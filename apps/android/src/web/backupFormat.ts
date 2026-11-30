// The Android backup reader accepts the same format and table names.
export const BACKUP_TABLES=["customers","expenses","receipts","students","student_guardians","student_groups","student_group_members","lesson_series","lessons","lesson_participants","lesson_reminders"] as const;
export type BackupTable=typeof BACKUP_TABLES[number];
export type WebBackup={format:"MK_RECEIPT_MOBILE_BACKUP";formatVersion:1;createdAt:string;businessId:string;business:Record<string,unknown>;data:Record<BackupTable,unknown[]>;notes:{attachmentsIncluded:false;receiptPdfsIncluded:false;restore:string}};

export function makeBackup(businessId:string,businessName:string,data:Record<BackupTable,unknown[]>,createdAt:string):WebBackup{
 return {format:"MK_RECEIPT_MOBILE_BACKUP",formatVersion:1,createdAt,businessId,business:{id:businessId,business_name:businessName},data,
  notes:{attachmentsIncluded:false,receiptPdfsIncluded:false,restore:"Export only. Importing this file does not change data automatically."}};
}

export function inspectBackupJson(raw:string,selectedBusinessId:string){
 let payload:unknown;
 try{payload=JSON.parse(raw)}catch{throw new Error("INVALID_BACKUP_FORMAT")}
 if(!payload||typeof payload!=="object"||Array.isArray(payload))throw new Error("INVALID_BACKUP_FORMAT");
 const item=payload as Record<string,unknown>;
 if(item.format!=="MK_RECEIPT_MOBILE_BACKUP"||item.formatVersion!==1||typeof item.businessId!=="string"||!item.data||typeof item.data!=="object"||Array.isArray(item.data))throw new Error("INVALID_BACKUP_FORMAT");
 if(item.businessId!==selectedBusinessId)throw new Error("DIFFERENT_BUSINESS");
 const tables=item.data as Record<string,unknown>;
 let records=0;
 for(const table of BACKUP_TABLES){
  const rows=tables[table];
  if(rows===undefined)continue;
  if(!Array.isArray(rows)||rows.length>10_000)throw new Error("INVALID_BACKUP_FORMAT");
  for(const row of rows){
   if(!row||typeof row!=="object"||Array.isArray(row)||(row as Record<string,unknown>).business_id!==selectedBusinessId||typeof (row as Record<string,unknown>).id!=="string")throw new Error("BACKUP_TENANT_MISMATCH");
  }
  records+=rows.length;
 }
 return {recordCount:records,createdAt:typeof item.createdAt==="string"?item.createdAt:null,attachmentsIncluded:item.notes&&typeof item.notes==="object"?(item.notes as Record<string,unknown>).attachmentsIncluded===true:false};
}
