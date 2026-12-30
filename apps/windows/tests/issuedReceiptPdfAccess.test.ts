import {beforeEach,describe,expect,it,vi} from "vitest";

const mocks=vi.hoisted(()=>({
  handlers:new Map<string,(event:unknown,input?:unknown)=>Promise<any>>(),
  openExternal:vi.fn(async (_url:string)=>{}),
  openPath:vi.fn(async (_path:string)=>""),
  showItemInFolder:vi.fn(),
  writeText:vi.fn(),
}));
vi.mock("electron",()=>({
  app:{getPath:vi.fn(()=>""),getVersion:vi.fn(()=>"1.1.19")},
  BrowserWindow:vi.fn(),
  clipboard:{writeText:mocks.writeText},
  dialog:{},
  ipcMain:{handle:(name:string,handler:(event:unknown,input?:unknown)=>Promise<any>)=>mocks.handlers.set(name,handler)},
  shell:{openExternal:mocks.openExternal,openPath:mocks.openPath,showItemInFolder:mocks.showItemInFolder},
}));
vi.mock("../apps/desktop/electron/ipc/security",()=>({
  assertTrustedSender:()=>{},
  assertPayloadSize:()=>{},
  withTimeout:(operation:Promise<unknown>)=>operation,
}));

import {registerDatabaseHandlers} from "../apps/desktop/electron/ipc/databaseHandlers";
import {SUPABASE_URL} from "../apps/desktop/electron/main/SupabaseCloudConfig";

const nativeRequest={requestId:"11111111-1111-4111-8111-111111111111",businessId:"22222222-2222-4222-8222-222222222222",deviceId:"33333333-3333-4333-8333-333333333333"};
const input={nativeRequest,clientName:"לקוח דמה",description:"שיעור בדיקה",amountAgorot:12000,paymentDate:"2026-11-29",paymentMethod:"cash"};

function setup(){
  const status={connected:true,businessId:nativeRequest.businessId,deviceId:nativeRequest.deviceId};
  const localResult={
    receipt:{...input,id:"cloud-receipt",receiptNumber:42,issuedAt:"2026-11-29T12:00:00Z",status:"active",originalPdfPath:null,clientName:"לקוח דמה",clientEmail:"dummy@example.test",clientPhone:"0500000000"},
    nextReceiptNumber:43,pdfCreated:true,pdfPath:"C:\\synthetic\\receipt.pdf",
  };
  const database={
    issueReceipt:vi.fn(async()=>localResult),
    getReceiptPdfPath:vi.fn(()=>localResult.pdfPath),
    getReceiptById:vi.fn(()=>localResult.receipt),
    recordError:vi.fn(),
  };
  const cloud={
    getStatus:vi.fn(()=>status),
    issueReceipt:vi.fn(async()=>({id:"cloud-receipt",receiptNumber:42})),
    getReceiptById:vi.fn(async()=>localResult.receipt),
    getReceiptCoreStatus:vi.fn(async()=>({nextReceiptNumber:43})),
    uploadReceiptPdf:vi.fn(async()=>("business-a/cloud-receipt/receipt-42.pdf")),
    assertCurrentDeviceActive:vi.fn(async()=>{}),
    getReceiptPdfUrl:vi.fn(async()=>`${SUPABASE_URL}/storage/v1/object/sign/receipt-documents/business-a/cloud-receipt/receipt-42.pdf?token=dummy`),
    downloadReceiptPdf:vi.fn(async()=>({receipt:localResult.receipt,filePath:"C:\\synthetic\\receipt.pdf"})),
  };
  registerDatabaseHandlers(database as any,{} as any,cloud as any);
  const invoke=(name:string,payload?:unknown)=>{const handler=mocks.handlers.get(name);if(!handler)throw new Error(`Missing IPC handler: ${name}`);return handler({},payload)};
  return {status,localResult,database,cloud,invoke};
}

describe("opening a newly issued Windows receipt",()=>{
  beforeEach(()=>{mocks.handlers.clear();mocks.openExternal.mockClear();mocks.openPath.mockClear();mocks.showItemInFolder.mockClear();mocks.writeText.mockClear()});
  it("uses the canonical cloud receipt ID for PDF and sharing, while history keeps its own cloud IDs",async()=>{
    const {cloud,invoke}=setup();
    const issued=await invoke("receipts:issue",input);
    expect(issued.success).toBe(true);
    expect(issued.data.receipt.id).toBe("cloud-receipt");
    expect((await invoke("receipts:open-pdf",{receiptId:"cloud-receipt"})).success).toBe(true);
    expect(cloud.getReceiptPdfUrl).toHaveBeenCalledWith("cloud-receipt","original");
    expect(mocks.openExternal).toHaveBeenCalledTimes(1);
    expect((await invoke("receipts:share-email",{receiptId:"cloud-receipt"})).success).toBe(true);
    expect((await invoke("receipts:share-whatsapp",{receiptId:"cloud-receipt"})).success).toBe(true);
    expect(cloud.downloadReceiptPdf).toHaveBeenNthCalledWith(1,"cloud-receipt");
    expect(cloud.downloadReceiptPdf).toHaveBeenNthCalledWith(2,"cloud-receipt");
    expect((await invoke("receipts:open-pdf",{receiptId:"older-cloud-receipt"})).success).toBe(true);
    expect(cloud.getReceiptPdfUrl).toHaveBeenLastCalledWith("older-cloud-receipt","original");
  });
  it("recovers an already-linked receipt without creating another local receipt or PDF",async()=>{
    const {cloud,database,invoke,localResult}=setup();
    cloud.getReceiptById.mockResolvedValueOnce({...localResult.receipt,originalPdfPath:"existing-key"} as any);
    const issued=await invoke("receipts:issue",{...input,clientName:"שונה"});
    expect(issued.success).toBe(true);
    expect(issued.data.receipt.clientName).toBe(input.clientName);
    expect(database.issueReceipt).not.toHaveBeenCalled();
    expect(cloud.uploadReceiptPdf).not.toHaveBeenCalled();
  });
  it("opens the just-issued local PDF if its cloud upload failed and blocks access after a business switch",async()=>{
    const {status,cloud,database,invoke}=setup();
    cloud.uploadReceiptPdf.mockRejectedValueOnce(new Error("CLOUD_RECEIPT_PDF_UPLOAD_FAILED"));
    const issued=await invoke("receipts:issue",input);
    expect(issued.success).toBe(true);
    expect(issued.data.warningCode).toContain("CLOUD_RECEIPT_PDF_UPLOAD_FAILED");
    expect((await invoke("receipts:open-pdf",{receiptId:"cloud-receipt"})).success).toBe(true);
    expect(database.getReceiptPdfPath).toHaveBeenCalledWith("cloud-receipt","original");
    expect(mocks.openPath).toHaveBeenCalledWith("C:\\synthetic\\receipt.pdf");
    expect(cloud.getReceiptPdfUrl).not.toHaveBeenCalled();
    expect(cloud.assertCurrentDeviceActive).toHaveBeenCalledTimes(1);
    cloud.assertCurrentDeviceActive.mockRejectedValueOnce(new Error("CLOUD_DEVICE_REVOKED"));
    const revoked=await invoke("receipts:open-pdf",{receiptId:"cloud-receipt"});
    expect(revoked.success).toBe(false);
    expect(mocks.openPath).toHaveBeenCalledTimes(1);
    status.businessId="business-b";
    const blocked=await invoke("receipts:open-pdf",{receiptId:"cloud-receipt"});
    expect(blocked.success).toBe(false);
    expect(blocked.error.code).toBe("RECEIPT_NOT_FOUND");
    expect(mocks.openPath).toHaveBeenCalledTimes(1);
  });
});
