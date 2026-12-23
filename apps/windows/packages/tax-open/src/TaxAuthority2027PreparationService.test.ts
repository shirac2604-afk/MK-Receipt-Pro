import {describe,expect,it} from "vitest";
import {TaxAuthority2027PreparationService,isTransmissionApproved,type TaxAuthority2027ApiPort,type TaxAuthority2027PersistencePort} from "./TaxAuthority2027PreparationService";

class MemoryPersistence implements TaxAuthority2027PersistencePort {
  created:any[]=[];
  updated:any[]=[];
  create(input:any){this.created.push(input);return input;}
  updateStatus(input:any){this.updated.push(input);return input;}
}

function api(overrides:Partial<TaxAuthority2027ApiPort>={}):TaxAuthority2027ApiPort {
  return {
    requestUploadLinks:async()=>({
      success:true,
      data:{
        uniqueId:"tx-1",
        files:[
          {fileName:"INI_N2027.txt",signUrl:"https://storage/init-ini",fileUniqueId:"ini-1",headers:{"x-goog-content-length-range":"0,1048576","x-goog-resumable":"start"}},
          {fileName:"BKMVDATA.TXT",signUrl:"https://storage/init-bkm",fileUniqueId:"bkm-1",headers:{"x-goog-content-length-range":"0,1048576","x-goog-resumable":"start"}},
        ],
      },
      error:null,
    }),
    uploadFile:async descriptor=>({fileUniqueId:descriptor.fileUniqueId,bytesUploaded:4,finalHttpStatus:200}),
    getFileStatuses:async items=>items.map(item=>({fileName:item.fileName,status:"Approved",description:"",uploadedDate:"2027-01-01T10:00:00.000Z",updatedDate:"2027-01-01T10:05:00.000Z",isFound:true,errorCode:null,errorMessage:null})),
    ...overrides,
  };
}

describe("TaxAuthority2027PreparationService",()=>{
  it("persists descriptors without credentials or signed URLs",async()=>{
    const persistence=new MemoryPersistence();
    const service=new TaxAuthority2027PreparationService({environment:"sandbox",api:api(),persistence,createId:(()=>{let n=0;return()=>`id-${++n}`})()});
    const result=await service.prepare({caseNumber:"039375365",startPeriod:"2027-01-01",endPeriod:"2027-01-31"});
    expect(result.files).toHaveLength(2);
    expect(persistence.created.map(row=>row.fileKind)).toEqual(["INI","BKM"]);
    expect(JSON.stringify(persistence.created)).not.toContain("signUrl");
    expect(JSON.stringify(persistence.created)).not.toContain("access_token");
  });

  it("marks a successful upload as Uploaded",async()=>{
    const persistence=new MemoryPersistence();
    const service=new TaxAuthority2027PreparationService({environment:"sandbox",api:api(),persistence,now:()=>new Date("2027-01-01T11:00:00.000Z")});
    const descriptor={fileName:"INI.TXT",signUrl:"https://storage/init",fileUniqueId:"ini-1",headers:{"x-goog-content-length-range":"0,1048576","x-goog-resumable":"start"} as const};
    await service.upload(descriptor,{fileName:"INI.TXT",bytes:new Uint8Array([1,2,3,4]),contentType:"text/plain"});
    expect(persistence.updated.at(-1)?.status).toBe("Uploaded");
  });

  it("records an upload error and rethrows it",async()=>{
    const persistence=new MemoryPersistence();
    const service=new TaxAuthority2027PreparationService({environment:"sandbox",api:api({uploadFile:async()=>{throw new Error("sandbox blocked")}}),persistence,now:()=>new Date("2027-01-01T11:00:00.000Z")});
    const descriptor={fileName:"INI.TXT",signUrl:"https://storage/init",fileUniqueId:"ini-1",headers:{"x-goog-content-length-range":"0,1048576","x-goog-resumable":"start"} as const};
    await expect(service.upload(descriptor,{fileName:"INI.TXT",bytes:new Uint8Array([1])})).rejects.toThrow("UPLOAD_FAILED");
    expect(persistence.updated.at(-1)?.status).toBe("Error");
  });

  it("refreshes status using fileUniqueId and persists Approved",async()=>{
    const persistence=new MemoryPersistence();
    const service=new TaxAuthority2027PreparationService({environment:"sandbox",api:api(),persistence});
    const statuses=await service.refreshStatuses([{fileUniqueId:"ini-1",fileName:"INI_N2027.txt"},{fileUniqueId:"bkm-1",fileName:"BKMVDATA.txt"}],"march-fileUniqueId");
    expect(statuses).toHaveLength(2);
    expect(persistence.updated.map(row=>row.status)).toEqual(["Approved","Approved"]);
  });
  it("maps September names back to stored IDs and rejects a per-file error",async()=>{
    const persistence=new MemoryPersistence();
    const files=[{fileUniqueId:"ini-1",fileName:"INI_N2027.txt"},{fileUniqueId:"bkm-1",fileName:"BKMVDATA.txt"}];
    const service=new TaxAuthority2027PreparationService({environment:"sandbox",api:api({getFileStatuses:async items=>items.map((item,i)=>({
      fileName:item.fileName,status:"Approved",description:"",uploadedDate:"0001-01-01T00:00:00",updatedDate:"0001-01-01T00:00:00",
      isFound:true,errorCode:i===1?5:null,errorMessage:i===1?"fixture error":null
    }))}),persistence});
    const statuses=await service.refreshStatuses(files,"september-fileName");
    expect(persistence.updated.map(row=>[row.fileUniqueId,row.status])).toEqual([["ini-1","Approved"],["bkm-1","Error"]]);
    expect(persistence.updated[0].uploadedAt).toBeNull();
    expect(isTransmissionApproved(files,statuses,"september-fileName")).toBe(false);
  });

  it("does not mark a partial upload successful",async()=>{
    const persistence=new MemoryPersistence();
    const service=new TaxAuthority2027PreparationService({environment:"sandbox",api:api({uploadFile:async descriptor=>({fileUniqueId:descriptor.fileUniqueId,bytesUploaded:4,finalHttpStatus:308})}),persistence});
    const {files}=await service.prepare({caseNumber:"123456789",startPeriod:"2027-01-01",endPeriod:"2027-01-31"});
    await expect(service.upload(files[0]!,{fileName:"fixture.pdf",bytes:new Uint8Array([1,2,3,4])})).rejects.toThrow("UPLOAD_FAILED");
    expect(persistence.updated.at(-1)?.status).toBe("Error");
  });
});
