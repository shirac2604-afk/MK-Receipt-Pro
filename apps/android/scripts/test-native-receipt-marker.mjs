import test from "node:test";
import assert from "node:assert/strict";
import {nativeReceiptMarker} from "../src/data/supabase/nativeReceiptMarker.ts";
const first="11111111-1111-4111-8111-111111111111", second="44444444-4444-4444-8444-444444444444";
const business="22222222-2222-4222-8222-222222222222", device="33333333-3333-4333-8333-333333333333";
const store=()=>{
 const values=new Map();
 return {getItem:async k=>values.get(k)??null,setItem:async(k,v)=>{values.set(k,v)},removeItem:async k=>{values.delete(k)}};
};
test("the SecureStore marker survives retry and reconstructed client until acknowledgment",async()=>{
 const storage=store();
 const a=await nativeReceiptMarker(storage,()=>first).begin(business,device);
 const reopened=nativeReceiptMarker(storage,()=>second);
 assert.deepEqual(await reopened.begin(business,device),{pending:a.pending,reused:true});
 await assert.rejects(reopened.begin(business,second),/DEVICE_CHANGED/);
 await assert.rejects(reopened.acknowledge(business,second),/MARKER_MISMATCH/);
 await reopened.acknowledge(business,first);
 assert.equal((await reopened.begin(business,device)).pending.requestId,second);
});
test("failed persistence stops issuance before sending any UUID",async()=>{
 await assert.rejects(nativeReceiptMarker({...store(),setItem:async()=>{throw Error("disk")}},()=>first).begin(business,device),/disk/);
});
