import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source=fs.readFileSync("src/auth/AuthService.ts","utf8");
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const staging=process.env.PHASE15_EXPECT_STAGING==="1";
const callback=staging?"mkreceiptprotest://auth/recovery":"mkreceiptpro://auth/recovery";
const fakeToken="a".repeat(32);
const fakeRefresh="b".repeat(32);

function makeService({setSessionError=null,userEmail="test@example.invalid"}={}){
  const calls=[];
  const recoveryClients=[];
  const mainAuth={signOut:async options=>{calls.push(["main-signout",options.scope]);return {error:null};}};
  const fakeRequire=id=>{
    if(id==="@supabase/supabase-js")return {createClient:(_url,_key,options)=>{
      assert.equal(options.auth.persistSession,false);
      const auth={
        resetPasswordForEmail:async(email,options)=>{calls.push(["request",email,options.redirectTo]);return {error:null};},
        setSession:async tokens=>{calls.push(["set-session",tokens.access_token,tokens.refresh_token]);return {error:setSessionError};},
        getUser:async()=>({data:{user:{email:userEmail}},error:null}),
        updateUser:async()=>{calls.push(["update"]);return {error:null};},
        signOut:async options=>{calls.push(["recovery-signout",options.scope]);return {error:null};}
      };
      recoveryClients.push(auth);
      return {auth};
    }};
    if(id==="../lib/supabase")return {supabase:{auth:mainAuth}};
    if(id==="../config/supabasePublic")return {SUPABASE_URL:"https://example.invalid",SUPABASE_PUBLISHABLE_KEY:"dummy"};
    if(id==="./passwordPolicy")return {MAX_PASSWORD_LENGTH:128,validateNewPassword:()=>null,validatePasswordNotLeaked:async()=>null};
    throw new Error(`Unexpected import: ${id}`);
  };
  const module={exports:{}};
  vm.runInNewContext(compiled,{module,exports:module.exports,require:fakeRequire,URL,URLSearchParams,Date});
  return {service:module.exports.AuthService,calls,recoveryClients};
}

test("only the dedicated recovery route is processed",()=>{
  const {service,recoveryClients}=makeService();
  assert.equal(service.isPasswordRecoveryCallback(callback),true);
  for(const url of [callback.replace("/recovery","/other"),callback.replace("://auth/","://evil/"),"https://auth/recovery","not-a-url","x".repeat(17_000),staging?"mkreceiptpro://auth/recovery":"mkreceiptprotest://auth/recovery"]){
    assert.equal(service.isPasswordRecoveryCallback(url),false);
  }
  assert.equal(recoveryClients.length,0);
});

test("a valid dummy callback verifies the session before changing a password",async()=>{
  const {service,calls}=makeService();
  const url=`${callback}#access_token=${fakeToken}&refresh_token=${fakeRefresh}&type=recovery`;
  await service.beginPasswordRecovery(url);
  assert.equal(service.hasPendingPasswordRecovery(),true);
  assert.deepEqual(calls[0],["set-session",fakeToken,fakeRefresh]);
  assert.deepEqual(calls[1],["main-signout","local"]);
  await service.completePasswordRecovery("a-long-dummy-password");
  assert.equal(service.hasPendingPasswordRecovery(),false);
  assert.ok(calls.some(call=>call[0]==="update"));
  assert.ok(calls.some(call=>call[0]==="recovery-signout"&&call[1]==="global"));
});

test("an invalid or rejected dummy callback cannot open the password form",async()=>{
  const {service,calls}=makeService({setSessionError:new Error("expired")});
  const url=`${callback}#access_token=${fakeToken}&refresh_token=${fakeRefresh}&type=recovery`;
  await assert.rejects(service.beginPasswordRecovery(url),/AUTH_RECOVERY_INVALID_LINK/);
  assert.equal(service.hasPendingPasswordRecovery(),false);
  assert.ok(calls.some(call=>call[0]==="recovery-signout"&&call[1]==="local"));
  await assert.rejects(service.beginPasswordRecovery(`${callback}#type=recovery`),/AUTH_RECOVERY_INVALID_LINK/);
});
