import {describe,expect,it} from "vitest";
import {beginNativeReceipt,acknowledgeNativeReceipt} from "../apps/desktop/renderer/src/pendingNativeReceipt";

const scope={businessId:"22222222-2222-4222-8222-222222222222",deviceId:"33333333-3333-4333-8333-333333333333"};
const first="11111111-1111-4111-8111-111111111111";
const second="44444444-4444-4444-8444-444444444444";
function store(){
 const values=new Map<string,string>();
 return {getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value)},removeItem:(key:string)=>{values.delete(key)}};
}
describe("native receipt operation identity",()=>{
 it("reuses persisted UUID after lost response or restart, until acknowledgment",()=>{
  const storage=store();
  const initial=beginNativeReceipt(storage,scope,()=>first);
  expect(initial.reused).toBe(false);
  expect(beginNativeReceipt(storage,scope,()=>second)).toEqual({request:initial.request,reused:true});
  expect(()=>acknowledgeNativeReceipt(storage,{...initial.request,requestId:second})).toThrow();
  acknowledgeNativeReceipt(storage,initial.request);
  expect(beginNativeReceipt(storage,scope,()=>second).request.requestId).toBe(second);
 });
 it("does not issue in a different registered device scope",()=>{
  const storage=store();
  beginNativeReceipt(storage,scope,()=>first);
  expect(()=>beginNativeReceipt(storage,{...scope,deviceId:second},()=>second)).toThrow();
 });
 it("fails closed if the persistent marker cannot be written",()=>{
  const storage={...store(),setItem:()=>{throw new Error("disk")}};
  expect(()=>beginNativeReceipt(storage,scope,()=>first)).toThrow("disk");
 });
});
