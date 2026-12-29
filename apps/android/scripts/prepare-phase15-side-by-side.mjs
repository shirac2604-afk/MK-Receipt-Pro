import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {stagingRecoverySources} from "./staging-recovery-overlay.mjs";

const PRODUCTION_PACKAGE="il.mkreceiptpro.android";
const STAGING_PACKAGE="il.mkreceiptpro.android.staging";
const PRODUCTION_CALLBACK="mkreceiptpro://auth/recovery";
const STAGING_CALLBACK="mkreceiptprotest://auth/recovery";

export function prepareSideBySide(root){
  const read=name=>fs.readFileSync(path.join(root,name),"utf8");
  const app=JSON.parse(read("app.json"));
  const source=read("src/auth/AuthService.ts");
  const staging=read("src/config/supabasePublic.staging.ts");
  const production=read("src/config/supabasePublic.ts");

  assert.equal(app.expo.android.package,PRODUCTION_PACKAGE);
  assert.equal(app.expo.scheme,"mkreceiptpro");
  assert.equal(app.expo.android.intentFilters,undefined);
  assert.equal(app.expo.version,"1.0.17");
  assert.match(production,/https:\/\/noimclnzzuxcszdotmby[.]supabase[.]co/);
  assert.match(staging,/https:\/\/ymcmmvnfrfntmllytpyu[.]supabase[.]co/);
  assert.doesNotMatch(staging,/noimclnzzuxcszdotmby/);
  assert.equal(source.split(PRODUCTION_CALLBACK).length-1,1);
  assert.equal(source.split('url.protocol!=="mkreceiptpro:"').length-1,1);
  assert.equal(source.split('url.protocol==="mkreceiptpro:"').length-1,1);

  app.expo.name="MK Receipt Pro בדיקה";
  app.expo.scheme="mkreceiptprotest";
  app.expo.android.package=STAGING_PACKAGE;
  // Validate every overlay before writing anything to the isolated build directory.
  const recoverySources=stagingRecoverySources(root);
  const stagedSource=recoverySources["src/auth/AuthService.ts"]
    .replace(PRODUCTION_CALLBACK,STAGING_CALLBACK)
    .replace('url.protocol!=="mkreceiptpro:"','url.protocol!=="mkreceiptprotest:"')
    .replace('url.protocol==="mkreceiptpro:"','url.protocol==="mkreceiptprotest:"');
  assert.doesNotMatch(stagedSource,/mkreceiptpro:\/\/auth\/recovery|url[.]protocol[!=]==?"mkreceiptpro:"/);
  fs.writeFileSync(path.join(root,"app.json"),JSON.stringify(app,null,2)+"\n");
  fs.writeFileSync(path.join(root,"src/auth/AuthService.ts"),stagedSource);
  fs.writeFileSync(path.join(root,"src/context/AuthContext.tsx"),recoverySources["src/context/AuthContext.tsx"]);
  fs.writeFileSync(path.join(root,"src/screens/AuthScreen.tsx"),recoverySources["src/screens/AuthScreen.tsx"]);
  fs.writeFileSync(path.join(root,"src/config/supabasePublic.ts"),staging);
  return {package:STAGING_PACKAGE,scheme:app.expo.scheme,callback:STAGING_CALLBACK,version:app.expo.version};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  console.log(JSON.stringify(prepareSideBySide(process.cwd())));
}
