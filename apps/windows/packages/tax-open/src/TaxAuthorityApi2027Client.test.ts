import {describe,expect,it} from "vitest";
import {TaxAuthorityApi2027Client,type TaxAuthorityHttpTransport,type TaxAuthorityOAuthTokenProvider} from "./TaxAuthorityApi2027Client";
import type {TaxAuthorityUploadFileDescriptor} from "./TaxAuthorityApi2027";

class QueueTransport implements TaxAuthorityHttpTransport {
  calls:Array<{input:string;init?:RequestInit}>=[];
  constructor(private readonly responses:Response[]){}
  async fetch(input:string,init?:RequestInit):Promise<Response>{
    this.calls.push(init===undefined?{input}:{input,init});
    const next=this.responses.shift();
    if(!next)throw new Error("NO_TEST_RESPONSE");
    return next;
  }
}

const tokenProvider:TaxAuthorityOAuthTokenProvider={getAccessToken:async()=>"sandbox-token"};
const descriptor:TaxAuthorityUploadFileDescriptor={
  fileName:"fixture.pdf",
  signUrl:"https://storage.googleapis.com/example/init",
  fileUniqueId:"file-1",
  headers:{"x-goog-content-length-range":"0,1048576","x-goog-resumable":"start"},
};

describe("TaxAuthorityApi2027Client",()=>{
  it("requests upload links with OAuth bearer token",async()=>{
    const transport=new QueueTransport([new Response(JSON.stringify({success:true,data:{uniqueId:"u1",files:[descriptor,{...descriptor,fileName:"fixture2.pdf",fileUniqueId:"file-2"}]},error:null}),{status:200,headers:{"Content-Type":"application/json"}})]);
    const client=new TaxAuthorityApi2027Client({config:{environment:"sandbox",enabled:true},tokenProvider,transport});
    const result=await client.requestUploadLinks({caseNumber:"039375365",startPeriod:"2026-01-01",endPeriod:"2026-12-31"});
    expect(result.success).toBe(true);
    expect(transport.calls[0]?.init?.method).toBe("POST");
    expect(JSON.parse(String(transport.calls[0]?.init?.body)).caseNumber).toBe(39375365);
    expect(transport.calls[0]?.init?.redirect).toBe("manual");
    expect((transport.calls[0]?.init?.headers as Record<string,string>).Authorization).toBe("Bearer sandbox-token");
  });

  it("initiates resumable upload and uploads a sandbox PDF",async()=>{
    const transport=new QueueTransport([
      new Response(null,{status:201,headers:{location:"https://storage.googleapis.com/example/upload-session"}}),
      new Response(null,{status:200}),
    ]);
    const client=new TaxAuthorityApi2027Client({config:{environment:"sandbox",enabled:true},tokenProvider,transport});
    const bytes=new TextEncoder().encode("%PDF-1.4");
    const result=await client.uploadFile(descriptor,{fileName:"fixture.pdf",contentType:"application/pdf",bytes});
    expect(result.bytesUploaded).toBe(8);
    expect(result.finalHttpStatus).toBe(200);
    expect(transport.calls[1]?.init?.method).toBe("PUT");
    expect((transport.calls[1]?.init?.headers as Record<string,string>)["Content-Range"]).toBe("bytes 0-7/8");
  });

  it("blocks INI/BKM payloads in sandbox while the published sandbox is PDF-only",async()=>{
    const transport=new QueueTransport([]);
    const client=new TaxAuthorityApi2027Client({config:{environment:"sandbox",enabled:true},tokenProvider,transport});
    await expect(client.uploadFile({...descriptor,fileName:"INI.TXT"},{fileName:"INI.TXT",contentType:"text/plain",bytes:new Uint8Array([1])})).rejects.toThrow("TAX_AUTHORITY_API_2027_SANDBOX_PDF_ONLY");
    expect(transport.calls).toHaveLength(0);
  });

  it("blocks production until production readiness is confirmed",async()=>{
    const client=new TaxAuthorityApi2027Client({config:{environment:"production",enabled:true},tokenProvider,transport:new QueueTransport([])});
    await expect(client.requestUploadLinks({caseNumber:"039375365",startPeriod:"2027-01-01",endPeriod:"2027-01-31"})).rejects.toThrow("TAX_AUTHORITY_API_2027_PRODUCTION_NOT_CONFIRMED");
  });

  it("gets statuses using fileUniqueId values as fileName",async()=>{
    const transport=new QueueTransport([new Response(JSON.stringify([{fileName:"file-1",status:"Approved",description:"",uploadedDate:"2026-08-30T10:00:00",updatedDate:"2026-08-30T10:01:00",isFound:true,errorCode:null,errorMessage:null}]),{status:200,headers:{"Content-Type":"application/json"}})]);
    const client=new TaxAuthorityApi2027Client({config:{environment:"sandbox",enabled:true},tokenProvider,transport});
    const statuses=await client.getFileStatuses([{fileName:"file-1"}]);
    expect(statuses[0]?.status).toBe("Approved");
  });
  it("rejects incomplete final PUT and never forwards bearer tokens to Google",async()=>{
    const transport=new QueueTransport([
      new Response(null,{status:201,headers:{location:"https://storage.googleapis.com/example/session"}}),
      new Response(null,{status:308,headers:{range:"bytes=0-7"}}),
    ]);
    const client=new TaxAuthorityApi2027Client({config:{environment:"sandbox",enabled:true},tokenProvider,transport});
    await expect(client.uploadFile(descriptor,{fileName:"fixture.pdf",contentType:"application/pdf",bytes:new TextEncoder().encode("%PDF-1.4")})).rejects.toThrow("FINAL_CHUNK_HTTP_308");
    expect(transport.calls.every(call=>call.init?.redirect==="manual"&&!new Headers(call.init?.headers).has("Authorization"))).toBe(true);
  });

  it("never uploads bytes to an untrusted signed or session URL",async()=>{
    const transport=new QueueTransport([new Response(null,{status:201,headers:{location:"https://storage.googleapis.com.evil.example/upload"}})]);
    const client=new TaxAuthorityApi2027Client({config:{environment:"sandbox",enabled:true},tokenProvider,transport});
    const payload={fileName:"fixture.pdf",contentType:"application/pdf",bytes:new TextEncoder().encode("%PDF-1.4")};
    await expect(client.uploadFile({...descriptor,signUrl:"http://storage.googleapis.com/file"},payload)).rejects.toThrow("UNTRUSTED_STORAGE_URL");
    expect(transport.calls).toHaveLength(0);
    await expect(client.uploadFile(descriptor,payload)).rejects.toThrow("UNTRUSTED_STORAGE_URL");
    expect(transport.calls).toHaveLength(1);
  });

  it("blocks empty files, renamed TXT, and malformed byte limits before network access",async()=>{
    const transport=new QueueTransport([]);
    const client=new TaxAuthorityApi2027Client({config:{environment:"sandbox",enabled:true},tokenProvider,transport});
    await expect(client.uploadFile(descriptor,{fileName:"fake.pdf",contentType:"application/pdf",bytes:new Uint8Array([1])})).rejects.toThrow("SANDBOX_PDF_ONLY");
    await expect(client.uploadFile(descriptor,{fileName:"fixture.pdf",contentType:"application/pdf",bytes:new Uint8Array()})).rejects.toThrow("EMPTY_FILE");
    await expect(client.uploadFile({...descriptor,headers:{...descriptor.headers,"x-goog-content-length-range":"100,10"}},{fileName:"fixture.pdf",contentType:"application/pdf",bytes:new TextEncoder().encode("%PDF-1.4")})).rejects.toThrow("INVALID_UPLOAD_SIZE_HEADER");
    expect(transport.calls).toHaveLength(0);
  });

  it("rejects a successful links response without both unique descriptors",async()=>{
    const transport=new QueueTransport([new Response(JSON.stringify({success:true,data:{uniqueId:"u1",files:[descriptor]},error:null}),{status:200})]);
    const client=new TaxAuthorityApi2027Client({config:{environment:"sandbox",enabled:true},tokenProvider,transport});
    await expect(client.requestUploadLinks({caseNumber:"123456789",startPeriod:"2027-01-01",endPeriod:"2027-01-31"})).rejects.toThrow("INVALID_UPLOAD_LINKS_RESPONSE");
  });

  it("rejects a missing or unexpected status response",async()=>{
    const transport=new QueueTransport([new Response(JSON.stringify([]),{status:200})]);
    const client=new TaxAuthorityApi2027Client({config:{environment:"sandbox",enabled:true},tokenProvider,transport});
    await expect(client.getFileStatuses([{fileName:"file-1"}])).rejects.toThrow("INCOMPLETE_STATUS_RESPONSE");
  });
});
