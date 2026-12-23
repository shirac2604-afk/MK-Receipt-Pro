import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";

const require=createRequire(import.meta.url);

const EXPECTED_ADVISORIES = new Set([
  "GHSA-w3rx-r6r6-pgpr",
  "GHSA-5p2g-fcmc-qvqq",
]);

let raw = "";
try {
  raw = execFileSync("npm", ["audit", "--omit=dev", "--json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
} catch (error) {
  raw = error?.stdout?.toString?.() ?? "";
}

if (!raw.trim()) {
  console.error("FAIL npm audit did not return JSON output");
  process.exit(1);
}

let audit;
try {
  audit = JSON.parse(raw);
} catch {
  console.error("FAIL npm audit returned invalid JSON");
  process.exit(1);
}

const counts = audit?.metadata?.vulnerabilities ?? {};
const severityOk =
  Number(counts.critical ?? 0) === 0 &&
  Number(counts.moderate ?? 0) === 0 &&
  Number(counts.low ?? 0) === 0;

const jsonText = JSON.stringify(audit);
const advisoryIds = new Set(
  [...jsonText.matchAll(/GHSA-[0-9A-Za-z-]+/g)].map((match) => match[0])
);

const imageSizePresent = Boolean(audit?.vulnerabilities?.["image-size"]);
const cleanAudit =
  advisoryIds.size === 0 &&
  Object.keys(audit?.vulnerabilities ?? {}).length === 0;
const documentedOnly =
  advisoryIds.size === EXPECTED_ADVISORIES.size &&
  [...EXPECTED_ADVISORIES].every((id) => advisoryIds.has(id)) &&
  imageSizePresent;
// GHSA-rwwr-mcmf-whxp describes plist's binary parseBinary() implementation.
// The Expo/xcode chain currently uses plist 3.1.1 for XML only; binary files
// are parsed by the separate bplist-parser dependency. Keep this exception
// exact and fail closed if the versions, API or dependency path change.
const plistAdvisory="GHSA-rwwr-mcmf-whxp";
const plistRoots=new Set(["@expo/cli","@expo/config","@expo/config-plugins","@expo/inline-modules","@expo/local-build-cache-provider","@expo/metro-config","@expo/prebuild-config","expo","expo-sharing","plist","simple-plist","xcode"]);
const foundRoots=Object.keys(audit?.vulnerabilities??{});
const lock=JSON.parse(fs.readFileSync(new URL("../package-lock.json",import.meta.url),"utf8"));
const simpleParse=fs.readFileSync(path.join(path.dirname(require.resolve("simple-plist")),"parse.js"),"utf8");
const plistFalsePositive=
  advisoryIds.size===1&&advisoryIds.has(plistAdvisory)&&
  foundRoots.length===plistRoots.size&&foundRoots.every(name=>plistRoots.has(name))&&
  lock.packages?.["node_modules/plist"]?.version==="3.1.1"&&
  lock.packages?.["node_modules/simple-plist"]?.version==="1.3.1"&&
  lock.packages?.["node_modules/xcode"]?.version==="4.0.0"&&
  lock.packages?.["node_modules/simple-plist"]?.dependencies?.plist==="^3.0.5"&&
  lock.packages?.["node_modules/simple-plist"]?.dependencies?.["bplist-parser"]==="0.3.1"&&
  typeof require("plist").parseBinary==="undefined"&&
  simpleParse.includes('require("bplist-parser")');
const advisoriesOk = cleanAudit || documentedOnly || plistFalsePositive;

console.log(severityOk ? "PASS" : "FAIL", "npm audit has no critical, moderate, or low advisories");
console.log(advisoriesOk ? "PASS" : "FAIL", "audit is clean or contains only documented image-size advisories");
console.log(cleanAudit || imageSizePresent || plistFalsePositive ? "PASS" : "FAIL", "no unexpected root advisory package is present");

if (!severityOk || !advisoriesOk || (!cleanAudit && !imageSizePresent && !plistFalsePositive)) {
  const findings = Object.entries(audit?.vulnerabilities ?? {}).map(([name, item]) => ({
    package: name,
    severity: item.severity,
    advisories: (item.via ?? [])
      .filter((entry) => typeof entry === "object")
      .map((entry) => entry.url ?? entry.name),
    fixAvailable: item.fixAvailable,
  }));
  console.error("Audit findings:", JSON.stringify(findings));
  console.error("Audit policy changed. Review new or changed npm advisories before release.");
  process.exit(1);
}

console.log("Android npm audit policy: 3/3");
