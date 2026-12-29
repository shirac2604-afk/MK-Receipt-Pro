# Android Staging password recovery code fallback

Issue #52. The 23 December 2026 device test established that Supabase Staging sent a reset email and verified its link (HTTP 303), but Chrome showed a blank page instead of opening the separate Staging app. The signed APK manifest contains `mkreceiptprotest` with a BROWSABLE VIEW intent filter. This fallback lets the owner type an email OTP inside the Staging app without passing a recovery URL through Chrome.

## Production separation

The existing Production Android source, link-only UI, and Phase 15 static gate remain unchanged. The exact reviewed fallback hunks are applied only by the existing side-by-side Staging preparation script to the isolated APK build workspace, after validating the dedicated test package, backend and callback. Every hunk must match exactly once or the build stops. The staged method also rejects any other backend/callback before contacting authentication. The tests exercise both isolation and invalid/mismatched codes.

**No Staging APK or device acceptance yet.** The Staging email template still needs to be configured; if the hosted mail configuration blocks editing, use an approved Staging-only mail configuration and verify a single test email before building or testing the fallback. Never alter Production mail settings.

## Staging email configuration

Only in Supabase project `ymcmmvnfrfntmllytpyu`, open Authentication → Email Templates → Reset password. Include `{{ .Token }}` as a one-time code in the message. A minimal Staging-only body is:

```html
<h2>איפוס סיסמה לאפליקציית הבדיקה</h2>
<p>קוד האימות החד־פעמי: <strong>{{ .Token }}</strong></p>
<p>פתחי את MK Receipt Pro בדיקה, הזיני את כתובת החשבון ולחצי ״שכחתי סיסמה״. הזיני את הקוד כדי לבחור סיסמה חדשה.</p>
<p>אם לא ביקשת איפוס, התעלמי מההודעה. אין למסור את הקוד לאיש.</p>
```

Do not change the Production template, keys, redirects, or user accounts. Supabase's default mail service has a low hourly send limit; avoid repeated requests. Do not put a real email address, OTP, reset link, or password in chat, logs, screenshots, or GitHub.

## Device acceptance

1. Install the **separate Staging** APK only after CI and package/signature verification. Keep the business app installed.
2. In the Staging app, request one reset email for the existing confirmed Staging test account. Read the one-time code in the email; do not tap the link.
3. Enter the email address and code in the app. A valid code must open the new-password form. A malformed, expired or wrong-account code must not open it.
4. Change to a policy-compliant test password. Verify that the new password signs in and that the previous test password does not. Do not use the Production password.
5. Only after this isolated end-to-end test decide whether to add a compatible code flow for Windows and whether to enable it in Production. The source code alone, template change alone, and CI alone are not device acceptance.

The recovery client is ephemeral (`persistSession:false`); `verifyOtp({email, token, type:"recovery"})` is checked against `getUser()` and the requested email before the update form appears. The existing password policy and sign-out steps still apply.
