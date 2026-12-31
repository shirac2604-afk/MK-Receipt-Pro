# Windows release signing and pull-request checks

Issue #101 changes build tooling only; the installer app ID, product/executable
names, upgrade version, NSIS settings, and runtime dependency resolutions are
preserved. No database migration, cloud configuration, tax API change, or
automatic release is included. Existing internal/unsigned/staging workflows retain a separately named unsigned test command with the same preflight checks and no publishing; these are not production releases. Current Windows regression workflows use Node 24. Historical version-pinned release workflows are not authorized to publish the current version.

## PR checks

Every pull request receives Windows and Android jobs with read-only permissions.
Windows checks the complete npm dependency tree at high severity, TypeScript,
unit and receipt/PDF/backup smoke tests, signing and upgrade contracts, and an
unsigned NSIS build that is neither uploaded nor published. Android uses the
existing reviewed audit policy, TypeScript and regression tests. The jobs must
not use production secrets, execute a signed release, or deploy an application.
Configure both PR jobs as required checks in the repository ruleset after
validating the first PR; a failing action alone does not prevent a manual merge.

Dependabot checks both npm packages and GitHub Actions weekly. No automatic
merges are enabled. Review lockfile changes and rerun tests before merging.

The temporary tar 8.2.3 override for app-builder-lib and node-gyp 13.2.0 override for @electron/rebuild address build-tool advisories. node-gyp 12 is incompatible with tar 8 stream extraction; version 13 supports it. The CI compatibility test exercises resolved CommonJS archive creation, extraction and node-gyp streaming APIs; the Windows NSIS build exercises the actual packaging chain. Remove the overrides once upstream packages adopt the patched versions. Windows tooling needs Node 24.15+ (CI uses Node 24). Review remaining
moderate-severity findings instead of disabling npm audit or forcing a downgrade.

## Signed Windows installer (manual only)

1. Obtain a trusted Windows code-signing identity appropriate to the developer
   or organization. The existing electron-builder PFX signing integration is
   supported only if the approved provider permits that signing mechanism.
   A hardware-backed/cloud signing service may require a separately reviewed
   integration.
2. Configure GitHub Actions secrets CSC_LINK and CSC_KEY_PASSWORD using the
   approved credential mechanism; never commit a certificate private key or its
   password or paste them into chat. Configure the repository variable
   WINDOWS_SIGNER_THUMBPRINT with the independently verified 40-hex-digit
   signing certificate thumbprint. Rotate it through the same review procedure.
3. After separate release authorization, manually run the production workflow
   from main. It requires signing credentials and forces electron-builder to
   refuse unsigned output. Production workflows use locked dependencies and
   block on the Windows full dependency audit.
4. Before uploading, the workflow verifies Authenticode status, expected signer
   and timestamp for both the application EXE and installer EXE, and generates
   SHA256SUMS.txt. The in-place upgrade workflow also retains its isolated
   1.1.19-to-1.1.20 installation test. No GitHub release is published.
5. A real signed installer and trusted certificate must still be verified on a
   Windows runner before claiming signing is complete. Do not distribute an
   unsigned preview as production. Certificate verification is not a guarantee
   that SmartScreen will never display a warning.

Auto-updater and automatic publishing are explicitly out of scope; enabling
either requires separate approval, signed update artifacts, and rollback tests.
