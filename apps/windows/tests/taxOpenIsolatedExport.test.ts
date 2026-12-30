import { describe, expect, it, vi } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { OpenFormatService } from "../packages/tax-open/src/OpenFormatService";
import { validateOpenFormatSnapshot } from "../packages/tax-open/src/OpenFormatCloudSnapshot";
vi.mock("electron",()=>({safeStorage:{}}));
import { SupabaseCloudService } from "../apps/desktop/electron/main/SupabaseCloudService";

const input={fromDate:"2026-08-01",toDate:"2026-08-31",targetRoot:"unused"};
const business={businessName:"עסק בדיקה",ownerName:"יצרן בדיקה",businessNumber:"999999999",
  taxStatus:"עוסק פטור",address:"רחוב בדיקה 1, עיר בדיקה"};
function receipt(index:number,date="2026-08-01",status:"active"|"cancelled"="active"){
  return {id:`synthetic-${index}`,receipt_number:index,payment_date:date,issued_at:`${date}T10:00:00.000Z`,
    client_name:`לקוח בדיקה ${index}`,client_phone:null,amount_agorot:10000,
    payment_method:"cash" as const,reference_number:null,status};
}
function snapshot(all:ReturnType<typeof receipt>[],last=all.at(-1)?.receipt_number??1000,next=last+1){
  const receipts=all.filter(row=>row.payment_date>=input.fromDate&&row.payment_date<=input.toDate);
  return {businessId:"business",snapshotAt:"2026-08-31T10:00:00Z",business,
    sequence:{lastIssuedNumber:last,nextNumber:next},historyCount:all.length,periodCount:receipts.length,
    history:all.map(row=>({number:row.receipt_number,date:row.payment_date})),receipts};
}
function service(data:unknown,error?:{message:string}){
  const cloud=Object.create(SupabaseCloudService.prototype);
  cloud.status={connected:true,businessId:"business",deviceId:"device",userId:"user"};
  cloud.assertCurrentDeviceActive=vi.fn(async()=>{});
  cloud.client={rpc:vi.fn(async()=>({data,error:error??null})),from:vi.fn(()=>{throw Error("unexpected direct query");})};
  return cloud;
}

describe("open format application export with isolated synthetic data", () => {
  it("exports over 1000 cloud receipts (including a cancellation) from one snapshot", async () => {
    // The A000 path field is only 50 characters. A short, unique folder at the
    // drive root keeps this test realistic on the Windows CI runner.
    const targetRoot = path.join(path.parse(os.tmpdir()).root, `tx-${crypto.randomBytes(4).toString("hex")}`);
    if (fs.existsSync(targetRoot)) throw new Error("Test target already exists");
    const originalRegistration = process.env.MK_TAX_SOFTWARE_REGISTRATION_NUMBER;
    process.env.MK_TAX_SOFTWARE_REGISTRATION_NUMBER = "00000000";
    const receipts=Array.from({length:1001},(_,i)=>receipt(1001+i,"2026-08-01",i===500?"cancelled":"active"));
    // Full history includes an out-of-range receipt; selected payload does not.
    const raw=snapshot([...receipts,receipt(2002,"2026-09-01")]);
    const cloud=service(raw);
    try {
      const result=await cloud.exportOpenFormat({...input,targetRoot});
      expect(cloud.client.rpc).toHaveBeenCalledTimes(1);
      expect(cloud.client.rpc).toHaveBeenCalledWith("get_open_format_snapshot",{
        p_business_id:"business",p_device_id:"device",p_from_date:input.fromDate,p_to_date:input.toDate
      });
      expect(cloud.client.from).not.toHaveBeenCalled();
      expect(result.documentCount).toBe(1001);
      expect(result.counts.total).toBe(2004);
      expect(result.validation.valid, result.validation.errors.join("; ")).toBe(true);

      const ini = fs.readFileSync(result.iniPath);
      const data = fs.readFileSync(result.dataArchivePath);
      expect(ini.subarray(0, 4).toString("ascii")).toBe("A000");
      expect(ini.subarray(24, 33).toString("ascii")).toBe(business.businessNumber);
      expect(ini.subarray(56, 64).toString("ascii")).toBe("00000000");
      const packageVersion = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")).version;
      expect(ini.subarray(84, 104).toString("ascii").trim()).toBe(packageVersion);
      expect(ini.subarray(184, 185).toString("ascii")).toBe("0"); // No bookkeeping ledger in this receipt-only export.
      expect(ini.subarray(185, 186).toString("ascii")).toBe("0");
      expect(data.subarray(0, 4).toString("ascii")).toBe("A100");
      expect(data.length).toBeLessThan(4 * 1024 * 1024);
      const records=data.toString("latin1").split("\r\n").filter(line=>line.startsWith("C100"));
      expect(records).toHaveLength(1001);
      expect(records[500].slice(25,45).trim()).toBe("1501");
      expect(records[500].slice(399,400)).toBe("1");
      expect(records[499].slice(399,400)).toBe(" ");
      expect(records.some(line=>line.slice(25,45).trim()==="2002")).toBe(false);
      expect(fs.readFileSync(result.report26Path, "utf8")).toContain("תוכנה: חשבוניות MK-Receipt-Pro");
      expect(fs.readFileSync(result.report54Path, "utf8")).toContain("תוכנה: חשבוניות MK-Receipt-Pro");
      expect(fs.readFileSync(result.report26Path, "utf8")).toContain(`מהדורה ${packageVersion}`);
      expect(fs.readFileSync(result.report54Path, "utf8")).toContain(`מהדורה ${packageVersion}`);
      const audit = JSON.parse(fs.readFileSync(path.join(result.folderPath, "OPEN-FORMAT-PRODUCTION-AUDIT.json"), "utf8"));
      expect(audit.cloudSnapshot).toMatchObject({source:"supabase_rpc",historyCount:1002,
        periodCount:1001,lastIssuedNumber:2002,nextNumber:2003});
      expect(audit.submissionReady).toBe(false);
      expect(audit.editionRegistrationConfirmed).toBe(false);
      expect(audit.issues).toContain("שם העסק חסר או מכיל ערך בדיקה.");
    } finally {
      if (originalRegistration === undefined) delete process.env.MK_TAX_SOFTWARE_REGISTRATION_NUMBER;
      else process.env.MK_TAX_SOFTWARE_REGISTRATION_NUMBER = originalRegistration;
      if (path.basename(targetRoot).startsWith("tx-") && path.dirname(targetRoot) === path.parse(os.tmpdir()).root) {
        fs.rmSync(targetRoot, { recursive: true, force: true });
      }
    }
  });

  it.each([
    ["missing first receipt",snapshot([receipt(1002)]),"OPEN_FORMAT_SEQUENCE_GAP: 1001"],
    ["missing before report period",snapshot([receipt(1001,"2026-06-01"),receipt(1003)]),"OPEN_FORMAT_SEQUENCE_GAP: 1002"],
    ["missing last issued receipt",snapshot([receipt(1001)],1002,1003),"OPEN_FORMAT_SEQUENCE_GAP: 1002"],
    ["outstanding number reservation",snapshot([receipt(1001)],1001,1003),"OPEN_FORMAT_SEQUENCE_GAP: 1002"],
    ["duplicate number",snapshot([receipt(1001),receipt(1001)]),"OPEN_FORMAT_SEQUENCE_DUPLICATE_OR_INVALID"],
    ["sequence behind receipts",snapshot([receipt(1001)],1000,1001),"OPEN_FORMAT_SEQUENCE_INCONSISTENT"],
    ["truncated result",{...snapshot([receipt(1001)]),receipts:[]},"OPEN_FORMAT_SNAPSHOT_INCOMPLETE"],
    ["missing sequence",{...snapshot([]),sequence:null},"OPEN_FORMAT_SNAPSHOT_INCOMPLETE"],
    ["unexpected status",{...snapshot([receipt(1001)]),receipts:[{...receipt(1001),status:"unknown"}]},"OPEN_FORMAT_SNAPSHOT_INCOMPLETE"],
    ["wrong period receipt",{...snapshot([receipt(1001)]),receipts:[receipt(1002)]},"OPEN_FORMAT_SNAPSHOT_INCOMPLETE"],
  ])("blocks %s before creating any output",(_label,raw,message)=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),"tax-gap-"));
    try{
      expect(()=>new OpenFormatService().export({...input,targetRoot:root},raw)).toThrow(message as string);
      expect(fs.readdirSync(root)).toEqual([]);
    }finally{fs.rmSync(root,{recursive:true,force:true});}
  });
  it("accepts an empty issuance history only when the initial sequence matches",()=>{
    expect(validateOpenFormatSnapshot(snapshot([]),input).rows).toEqual([]);
  });
  it("accepts a date-filtered range with nonconsecutive selected numbers when full history is continuous",()=>{
    const raw=snapshot([receipt(1001),receipt(1002,"2026-09-01"),receipt(1003)]);
    expect(validateOpenFormatSnapshot(raw,input).rows.map(r=>r.receipt_number)).toEqual([1001,1003]);
  });
  it("rejects offline, foreign business and failed RPC without a local fallback",async()=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),"tax-offline-"));
    try{
      const target={...input,targetRoot:root};
      const offline=service(snapshot([]));offline.status.connected=false;
      await expect(offline.exportOpenFormat(target)).rejects.toThrow("OPEN_FORMAT_CLOUD_REQUIRED");
      expect(offline.client.rpc).not.toHaveBeenCalled();
      const expired=service(snapshot([]));
      await expect(expired.exportOpenFormat(target,Date.now()-1)).rejects.toThrow("OPERATION_TIMEOUT");
      expect(expired.client.rpc).not.toHaveBeenCalled();
      const foreign=service({...snapshot([]),businessId:"other"});
      await expect(foreign.exportOpenFormat(target)).rejects.toThrow("OPEN_FORMAT_SNAPSHOT_INCOMPLETE");
      const unavailable=service(null,{message:"network error"});
      await expect(unavailable.exportOpenFormat(target)).rejects.toThrow("OPEN_FORMAT_CLOUD_FETCH_FAILED");
      expect(unavailable.client.from).not.toHaveBeenCalled();
      expect(fs.readdirSync(root)).toEqual([]);
    }finally{fs.rmSync(root,{recursive:true,force:true});}
  });
});
