# Phase 15 — Staging upgrade builds

## December 2026 Android correction

The former Android workflow produced an in-place Staging upgrade with the production package ID. It is not appropriate for the owner's phone while the business app is installed. The current Android Staging workflow instead builds `il.mkreceiptpro.android.staging` with scheme `mkreceiptprotest`, so it can be installed alongside the production app. Its exact Staging redirect callback is `mkreceiptprotest://auth/recovery`; this must be allowlisted in Staging before testing email recovery. The build verifies the real APK and uploads it with a checksum. Do not use the historical in-place APK for device QA.

## Fixed target

The Phase 15 branch targets only Supabase project `MK-Receipt-Pro-Phase9-Staging` (`ymcmmvnfrfntmllytpyu`). It must not contact the Production project (`noimclnzzuxcszdotmby`) while password recovery is tested.

The original callback `mkreceiptpro://auth/recovery` was allowlisted in Staging on 2026-08-26. The separate Android test app requires the additional exact callback `mkreceiptprotest://auth/recovery`. Its presence has not yet been verified.

## Windows

Run the manual GitHub Actions workflow **Phase 15 Staging Windows Installer**. It copies the dedicated Staging configuration only inside the runner, preserves the stable app ID `il.co.mkreceipt.desktop`, creates an unsigned internal NSIS installer, and uploads a SHA-256 checksum. The artifact expires after seven days.

This is an in-place upgrade for a device that already has the Windows app. Because it uses Staging, sign in with a Staging account after the upgrade; do not use it as a Production installer.

## Android

The Android source default remains Production. The manual **Phase 15 Staging Android Side-by-Side APK** workflow runs the production source gates, then changes the package, scheme, callback and Supabase project only inside the build runner. It requires the existing `EXPO_TOKEN` secret for the `shirac` Expo account. Its output is an internal APK with a distinct Android package, not a Play Store submission. Verify the artifact and the Staging redirect configuration before installing it for device QA.

## Release boundary

No Production Auth setting or installed business app is changed by the Staging build. After manual recovery tests pass, review separately before any Production release.
