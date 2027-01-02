import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const workflows = [
  "student-module-windows-production-build.yml",
  "windows-1.1.20-production.yml",
];
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
assert.match(pkg.scripts["release:production:win"], /--config\.forceCodeSigning=true --publish never/);
assert.equal(pkg.scripts["release:test:win"],
  pkg.scripts["release:production:win"].replace(" --config.forceCodeSigning=true", ""));
for (const name of ["windows-internal-build.yml", "windows-unsigned-test-build.yml", "phase15-staging-windows-installer.yml"]) {
  const workflow = fs.readFileSync(path.resolve("../..", ".github/workflows", name), "utf8");
  assert.ok(workflow.includes("run: npm run release:test:win"), name);
  assert.ok(!workflow.includes("run: npm run release:production:win"), name);
}
const verifier = fs.readFileSync("scripts/verify-production-signatures.ps1", "utf8");
for (const requirement of [
  "Get-AuthenticodeSignature", '$signature.Status -ne "Valid"',
  "SignerCertificate.Thumbprint", "TimeStamperCertificate",
  "win-unpacked/MaptehotLaHatzlaha.exe", "SHA256SUMS.txt",
]) assert.ok(verifier.includes(requirement), requirement);
for (const name of workflows) {
  const workflow = fs.readFileSync(path.resolve("../..", ".github/workflows", name), "utf8");
  assert.ok(workflow.includes("workflow_dispatch:"));
  assert.ok(workflow.includes("refs/heads/main"));
  assert.ok(workflow.includes("CSC_LINK: ${{ secrets.CSC_LINK }}"));
  assert.ok(workflow.includes("CSC_KEY_PASSWORD: ${{ secrets.CSC_KEY_PASSWORD }}"));
  assert.ok(workflow.includes("WINDOWS_SIGNER_THUMBPRINT: ${{ vars.WINDOWS_SIGNER_THUMBPRINT }}"));
  const requireCredentials = workflow.indexOf("Require Windows code-signing credentials");
  const build = workflow.indexOf("run: npm run release:production:win");
  const verify = workflow.indexOf("run: ./scripts/verify-production-signatures.ps1");
  const upload = workflow.indexOf("uses: actions/upload-artifact");
  assert.ok(requireCredentials >= 0 && requireCredentials < build && build < verify && verify < upload, name);
  assert.ok(!workflow.includes("Unsigned installer."), name);
}
console.log("✓ Both manual production workflows require and verify signed Windows executables");
