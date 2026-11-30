import {supabase} from "../lib/supabase";
import {listMyBusinesses} from "./readModel";
import {BACKUP_TABLES,inspectBackupJson,makeBackup,type BackupTable} from "./backupFormat";

async function readBackupTable(table:BackupTable,businessId:string):Promise<unknown[]>{
 const rows:unknown[]=[];
 const pageSize=500;
 for(let offset=0;offset<=10_000;offset+=pageSize){
  const {data,error}=await supabase.from(table).select("*").eq("business_id",businessId).order("id").range(offset,offset+pageSize-1);
  if(error)throw new Error("BACKUP_READ_FAILED");
  rows.push(...data??[]);
  if(rows.length>10_000)throw new Error("BACKUP_TOO_LARGE");
  if((data?.length??0)<pageSize)return rows;
 }
 throw new Error("BACKUP_TOO_LARGE");
}

export async function downloadBusinessBackup(businessId:string){
 const current=(await listMyBusinesses()).find(b=>b.id===businessId);
 if(!current)throw new Error("BUSINESS_ACCESS_DENIED");
 const data={} as Record<BackupTable,unknown[]>;
 for(const table of BACKUP_TABLES)data[table]=await readBackupTable(table,businessId);
 if(!(await listMyBusinesses()).some(b=>b.id===businessId))throw new Error("BUSINESS_ACCESS_DENIED");
 const createdAt=new Date().toISOString();
 const content=JSON.stringify(makeBackup(businessId,current.name,data,createdAt));
 const url=URL.createObjectURL(new Blob([content],{type:"application/json;charset=utf-8"}));
 const link=document.createElement("a");link.href=url;link.download=`MK-Receipt-Pro-Mobile-Backup-${createdAt.slice(0,10)}.json`;
 try{document.body.appendChild(link);link.click()}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),60_000)}
 return BACKUP_TABLES.reduce((count,table)=>count+data[table].length,0);
}

export async function inspectBusinessBackupFile(file:File,businessId:string){
 if(file.size<=0||file.size>25*1024*1024)throw new Error("BACKUP_TOO_LARGE");
 return inspectBackupJson(await file.text(),businessId);
}
