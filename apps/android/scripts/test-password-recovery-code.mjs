import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import {stagingRecoverySources} from "./staging-recovery-overlay.mjs";

const alreadyStaged=process.env.PHASE15_EXPECT_STAGING==="1";
const source=alreadyStaged?fs.readFileSync("src/auth/AuthService.ts","utf8"):
  stagingRecoverySources(process.cwd())["src/auth/AuthService.ts"]
    .replace('PASSWORD_RESET_REDIRECT_URL="mkreceiptpro://auth/recovery"', 'PASSWORD_RESET_REDIRECT_URL="mkreceiptprotest://auth/recovery"');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;

function makeService({verifyError=null,verifiedEmail="test@example.invalid",backend="https://ymcmmvnfrfntmllytpyu.supabase.co"}={}){
  const calls=[];
  const email="test@example.invalid";
  const fakeRequire=id=>{
    if(id==="@supabase/supabase-js")return {createClient:(_url,_key,options)=>{
      assert.equal(options.auth.persistSession,false);
      return {auth:{
        verifyOtp:async input=>{calls.push(["verify",input]);return {data:{session:{},user:{email:verifiedEmail}},error:verifyError};},
        getUser:async()=>({data:{user:{email:verifiedEmail}},error:null}),
        updateUser:async()=>{calls.push(["update"]);return {error:null};},
        signOut:async options=>{calls.push(["recovery-signout",options.scope]);return {error:null};}
      }};
    }};
    if(id==="../lib/supabase")return {supabase:{auth:{signOut:async options=>{calls.push(["main-signout",options.scope]);return {error:null};}}}};
    if(id==="../config/supabasePublic")return {SUPABASE_URL:backend,SUPABASE_PUBLISHABLE_KEY:"dummy"};
    if(id==="./passwordPolicy")return {MAX_PASSWORD_LENGTH:128,validateNewPassword:()=>null,validatePasswordNotLeaked:async()=>null};
    throw new Error(`Unexpected import: ${id}`);
  };
  const module={exports:{}};
  vm.runInNewContext(compiled,{module,exports:module.exports,require:fakeRequire,URL,URLSearchParams,Date});
  return {service:module.exports.AuthService,calls,email};
}

test("a valid dummy email code opens only a temporary recovery session",async()=>{
  const {service,calls,email}=makeService();
  await service.beginPasswordRecoveryWithCode(email,"123456");
  assert.equal(calls[0][0],"verify");
  assert.equal(calls[0][1].email,email);
  assert.equal(calls[0][1].token,"123456");
  assert.equal(calls[0][1].type,"recovery");
  assert.equal(service.hasPendingPasswordRecovery(),true);
  assert.ok(calls.some(call=>call[0]==="main-signout"&&call[1]==="local"));
  await service.completePasswordRecovery("dummy-password-long-enough");
  assert.equal(service.hasPendingPasswordRecovery(),false);
  assert.ok(calls.some(call=>call[0]==="update"));
  assert.ok(calls.some(call=>call[0]==="recovery-signout"&&call[1]==="global"));
});

test("invalid, rejected or identity-mismatched code never opens the password form",async()=>{
  for(const options of [{code:"12x456"},{code:"123456",verifyError:new Error("expired")},{code:"123456",verifiedEmail:"other@example.invalid"}]){
    const {service,calls,email}=makeService(options);
    await assert.rejects(service.beginPasswordRecoveryWithCode(email,options.code),/AUTH_RECOVERY_INVALID_CODE/);
    assert.equal(service.hasPendingPasswordRecovery(),false);
    assert.equal(calls.some(call=>call[0]==="main-signout"),false);
  }
});

test("even with the Staging overlay present, another backend cannot verify a code",async()=>{
  const {service,calls,email}=makeService({backend:"https://example.invalid"});
  await assert.rejects(service.beginPasswordRecoveryWithCode(email,"123456"),/AUTH_RECOVERY_INVALID_CODE/);
  assert.equal(service.hasPendingPasswordRecovery(),false);
  assert.deepEqual(calls,[]);
});
