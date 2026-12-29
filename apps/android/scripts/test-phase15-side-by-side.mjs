import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {prepareSideBySide} from "./prepare-phase15-side-by-side.mjs";

const sourceRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");

test("Staging preparation isolates package, link and backend without changing production sources",()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"mk-recovery-stage-"));
  const files=["app.json","src/auth/AuthService.ts","src/context/AuthContext.tsx","src/screens/AuthScreen.tsx","src/config/supabasePublic.ts","src/config/supabasePublic.staging.ts"];
  try{
    for(const file of files){
      fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});
      fs.copyFileSync(path.join(sourceRoot,file),path.join(root,file));
    }
    const original=Object.fromEntries(files.map(file=>[file,fs.readFileSync(path.join(sourceRoot,file),"utf8")]));
    const identity=prepareSideBySide(root);
    const app=JSON.parse(fs.readFileSync(path.join(root,"app.json"),"utf8"));
    const auth=fs.readFileSync(path.join(root,"src/auth/AuthService.ts"),"utf8");
    const cfg=fs.readFileSync(path.join(root,"src/config/supabasePublic.ts"),"utf8");
    assert.equal(identity.package,"il.mkreceiptpro.android.staging");
    assert.equal(app.expo.android.package,identity.package);
    assert.equal(app.expo.scheme,"mkreceiptprotest");
    assert.equal(app.expo.name,"MK Receipt Pro בדיקה");
    assert.equal(app.expo.android.intentFilters,undefined);
    assert.equal(auth.includes(identity.callback),true);
    assert.equal(auth.includes('url.protocol!=="mkreceiptprotest:"'),true);
    assert.equal(auth.includes('url.protocol==="mkreceiptprotest:"'),true);
    assert.equal(cfg.includes("ymcmmvnfrfntmllytpyu"),true);
    assert.equal(cfg.includes("noimclnzzuxcszdotmby"),false);
    assert.doesNotMatch(original["src/auth/AuthService.ts"],/verifyOtp|beginPasswordRecoveryWithCode/);
    assert.doesNotMatch(original["src/context/AuthContext.tsx"],/beginPasswordRecoveryWithCode/);
    assert.doesNotMatch(original["src/screens/AuthScreen.tsx"],/one-time-code|beginPasswordRecoveryWithCode/);
    assert.match(auth,/verifyOtp\(\{email,token:code,type:"recovery"\}\)/);
    assert.match(auth,/SUPABASE_URL!=="https:\/\/ymcmmvnfrfntmllytpyu\.supabase\.co"/);
    assert.match(fs.readFileSync(path.join(root,"src/context/AuthContext.tsx"),"utf8"),/beginPasswordRecoveryWithCode/);
    assert.match(fs.readFileSync(path.join(root,"src/screens/AuthScreen.tsx"),"utf8"),/autoComplete="one-time-code"/);
    for(const file of files)assert.equal(fs.readFileSync(path.join(sourceRoot,file),"utf8"),original[file]);
    assert.throws(()=>prepareSideBySide(root));
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
