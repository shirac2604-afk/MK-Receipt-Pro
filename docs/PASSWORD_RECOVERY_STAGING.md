# Password recovery — Staging activation and test plan

## Side-by-side Android test build (December 2026)

The original Phase 15 APK used the production Android package and could replace the business app on the owner's phone. The manual staging workflow now prepares a separate package, `il.mkreceiptpro.android.staging`, with the display name `MK Receipt Pro בדיקה` and a separate URL scheme. It still uses only the isolated Staging backend. It must not be mistaken for a production upgrade.

Before sending a reset email from this test build, add the exact callback `mkreceiptprotest://auth/recovery` to the **Staging project's** additional redirect URLs and check that the Reset Password email template follows its confirmation link. Do not change Production Auth settings. The existing mailbox may be used for a separate Staging test account; no second inbox or production password is needed. The owner should open the test email herself, without posting any link, token or password in GitHub or chat. The staging project may be paused between tests and must be checked for availability before the test.

The workflow verifies the separate APK package and signature and uploads the actual APK plus SHA-256. Source and CI checks alone do not prove that the email link works on a phone. Do not install an unverified old Phase 15 APK over the business app.

## Scope

Phase 15 uses Supabase's password-reset link for Android and Windows. Each client sends the request through a short-lived, non-persistent Auth client. The regular app uses `mkreceiptpro://auth/recovery`; the separate Android test build uses `mkreceiptprotest://auth/recovery`.

The app accepts only that scheme, host and path, requires `type=recovery`, bounds both tokens, establishes the recovery session in memory, verifies its user with Supabase, applies the existing password policy, then globally signs out sessions after a successful update. The renderer never receives the recovery URL or its tokens on Windows.

## Staging-only activation

In the **Staging** Supabase project, open Authentication → URL Configuration and add this exact redirect URL to the additional redirect allowlist:

`mkreceiptpro://auth/recovery`

Keep custom SMTP disabled: it is not required for this personal Staging flow. Keep the default Reset Password email as a link using `{{ .ConfirmationURL }}`, not the OTP variable `{{ .Token }}`.

Do not add either callback to Production or change Production Auth settings in this phase. Shipping password recovery in a Production installer requires the Staging checks below and separate review.

## Required test cases

Test Android in the separate Staging app and Windows only on an isolated test machine:

1. Request a reset link for a known account and an unknown address. The UI must use neutral wording and not reveal whether an account exists.
2. Open the email link on the same platform. It must open MK Receipt Pro directly and show the new-password form only after the recovery session is verified.
3. Try a short, overlong, common, or email-derived password. The app must refuse it.
4. Submit a compliant password. Confirm that the new password works and the old password no longer works.
5. Confirm that the app clears the recovery session after completion and that every existing sign-in is disconnected.
6. Request repeated reset links. Confirm the local one-minute cooldown; Supabase Auth server-side limits remain authoritative.
7. If an email-security scanner consumes a link before it is opened, request a fresh link. Do not reuse or share a reset link.

## Explicit non-goals

- No Production Supabase setting is changed.
- No custom SMTP or Gmail configuration is needed.
- No reset token or recovery session is stored persistently.
- No reset token is exposed through Electron preload/IPC.
- A Staging APK is built separately from the business app. A Production installer or upgrade still requires its own review and device QA.
