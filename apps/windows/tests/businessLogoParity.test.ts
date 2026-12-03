import {afterEach,describe,expect,it,vi} from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
vi.mock("electron",()=>({safeStorage:{}}));
import {SupabaseCloudService} from "../apps/desktop/electron/main/SupabaseCloudService";

const directories:string[]=[];
afterEach(()=>{
 for(const directory of directories.splice(0)){
  if(path.dirname(directory)===os.tmpdir()&&path.basename(directory).startsWith("logo-parity-"))
   fs.rmSync(directory,{recursive:true,force:true});
 }
});

function fixture(businessId:string,logoKey:string|null,bytes:string){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"logo-parity-"));directories.push(dir);
 const download=vi.fn(async()=>({data:new Blob([bytes],{type:"image/jpeg"}),error:null}));
 const fromBucket=vi.fn(()=>({download}));
 const service=Object.create(SupabaseCloudService.prototype) as SupabaseCloudService;
 Object.assign(service,{
  status:{connected:true,businessId},userDataPath:dir,
  assertCurrentDeviceActive:async()=>{},requireBusinessId:()=>businessId,
  client:{from:()=>({select:()=>({eq:()=>({single:async()=>({data:{id:businessId,
   business_name:"Dummy Business",logo_storage_key:logoKey},error:null})})})}),
   storage:{from:fromBucket}}
 });
 return {service,dir,download,fromBucket};
}

describe("Windows business logo isolation",()=>{
 it("reads the Windows bucket and saves its downloaded logo under the selected business",async()=>{
  const business="a1383149-793c-4eab-a540-176c0549b79b";
  const x=fixture(business,`${business}/branding/logo.jpg`,"windows-logo");
  const profile=await x.service.getBusinessSettings(null);
  expect(x.fromBucket).toHaveBeenCalledWith("business-assets");
  expect(profile?.logoPath).toBe(path.join(x.dir,"cloud","branding",business,"business-logo.jpg"));
  expect(fs.readFileSync(profile!.logoPath!,"utf8")).toBe("windows-logo");
 });

 it("reads an Android logo from its private bucket without trusting another business path",async()=>{
  const business="a1383149-793c-4eab-a540-176c0549b79b";
  const x=fixture(business,`${business}/logo`,"android-logo");
  const profile=await x.service.getBusinessSettings(null);
  expect(x.fromBucket).toHaveBeenCalledWith("business-branding");
  expect(profile?.logoPath).toBe(path.join(x.dir,"cloud","branding",business,"business-logo.jpg"));
  const y=fixture(business,"b1383149-793c-4eab-a540-176c0549b79b/branding/logo.jpg","wrong-business");
  expect((await y.service.getBusinessSettings(null))?.logoPath).toBeNull();
  expect(y.fromBucket).not.toHaveBeenCalled();
 });

 it("rejects the old shared cloud cache even when the local record has the selected business ID",async()=>{
  const business="a1383149-793c-4eab-a540-176c0549b79b";
  const x=fixture(business,null,"unused");
  const oldSharedPath=path.join(x.dir,"cloud","branding","business-logo.jpg");
  const profile=await x.service.getBusinessSettings({id:business,logoPath:oldSharedPath} as never);
  expect(profile?.logoPath).toBeNull();
  expect(x.fromBucket).not.toHaveBeenCalled();
 });
});
