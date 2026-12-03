# Afaan Oromoo translation needed

44 string(s) are not covered by the approved 370-term sheet (docs/UI_Terms_Afaan_Oromoo.xlsx) and have no Afaan Oromoo translation yet. They currently display in English even when AO is selected.

Once translated, add the Afaan Oromoo text under the matching key in `messages/overrides.om.json`, then run `npm run i18n:generate`.

Regenerate this file with `npm run i18n:translation-doc` whenever new untranslated strings are added.

| Key | English text | Where used |
| --- | --- | --- |
| `app.accountLockedJustNow` | Too many failed attempts. This account is now locked for {n} minutes. | `lib/auth/actions.ts` |
| `app.accountLockedUntil` | This account is locked until {time}. | `lib/auth/actions.ts` |
| `app.accountNotActive` | This account is not active. Contact Main Management. | `lib/auth/actions.ts` |
| `app.accountNotFound` | Account not found. | `lib/admin/actions.ts` |
| `app.accountsTableCaption` | The five fixed accounts (D8: never added to or deleted here). | `app/(app)/main-management/users/page.tsx` |
| `app.activateAccount` | Activate account | `app/(app)/main-management/users/[id]/user-detail-actions.tsx` |
| `app.cannotDeactivateOwnAccount` | Main Management cannot deactivate its own account. | `lib/admin/actions.ts` |
| `app.cannotIssueToOwnAccount` | Main Management cannot issue a temporary credential to its own account. | `app/(app)/main-management/users/[id]/user-detail-actions.tsx`<br>`lib/admin/actions.ts` |
| `app.comingSoonBody` | This screen is part of a later phase. | `components/states/coming-soon.tsx` |
| `app.comingSoonTitle` | Not built yet | `components/states/coming-soon.tsx` |
| `app.contactUsername` | Username | `app/(app)/main-management/users/page.tsx`<br>`app/(app)/main-management/users/[id]/page.tsx`<br>`app/(app)/profile/profile-tabs.tsx` |
| `app.credentialExpiryMinutes` | Temporary credential expiry (minutes) | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.deactivateAccount` | Deactivate account | `app/(app)/main-management/users/[id]/user-detail-actions.tsx` |
| `app.emailStatusPlaceholder` | No reachable email | `app/(app)/main-management/users/page.tsx` |
| `app.emailStatusReal` | Has email | `app/(app)/main-management/users/page.tsx` |
| `app.fiscalYearPendingQ28` | Pending (Q28) — set by Main Management once the accountant answers | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.fiscalYearStartDay` | Fiscal year start day | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.fiscalYearStartMonth` | Fiscal year start month | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.forcedPasswordChangeBody` | You signed in with a temporary credential. Set a new password to continue. | `app/(auth)/reset-password/reset-password-form.tsx` |
| `app.idleTimeoutMinutes` | Idle session timeout (minutes) | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.issueTemporaryCredential` | Issue temporary credential | `app/(app)/main-management/users/[id]/user-detail-actions.tsx` |
| `app.lastSignIn` | Last sign-in | `app/(app)/main-management/users/page.tsx`<br>`app/(app)/main-management/users/[id]/page.tsx`<br>`app/(app)/profile/profile-tabs.tsx` |
| `app.linkSentBody` | If that email is on an account, a reset link has been sent. It stays valid for {n} minutes. | `app/(auth)/forgot-password/forgot-password-form.tsx` |
| `app.lockAttempts` | Failed sign-in attempts before lock | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.lockMinutes` | Lockout duration (minutes) | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.never` | Never | `app/(app)/main-management/users/page.tsx`<br>`app/(app)/main-management/users/[id]/page.tsx`<br>`app/(app)/profile/profile-tabs.tsx` |
| `app.noEmailExplanation` | If this account has no reachable email, Main Management can issue a temporary credential instead (User Management). | `app/(auth)/forgot-password/forgot-password-form.tsx` |
| `app.noNotificationsYet` | Nothing here yet. | `app/(app)/notifications/page.tsx` |
| `app.overrideReason` | Reason | `app/(app)/main-management/users/[id]/user-detail-actions.tsx` |
| `app.passwordMinLength` | Minimum password length | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.passwordRequireNumber` | Password must include a number | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.reasonRequired` | Enter a reason. | `app/(app)/main-management/users/[id]/user-detail-actions.tsx`<br>`lib/admin/actions.ts` |
| `app.resetLinkMinutes` | Password reset link validity (minutes) | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.securitySettings` | Security | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.sessionExpiredBody` | You were signed out after {n} minutes without activity. | `components/app-shell/app-shell.tsx` |
| `app.settingsSaved` | Settings saved | `app/(app)/main-management/settings/settings-form.tsx` |
| `app.signInToContinue` | Sign in to continue | `app/(auth)/sign-in/sign-in-form.tsx` |
| `app.temporaryCredentialExpiresIn` | Expires in {n} minutes, or at first sign-in, whichever comes first. | `app/(app)/main-management/users/[id]/user-detail-actions.tsx` |
| `app.temporaryCredentialIssued` | Temporary credential issued | `app/(app)/main-management/users/[id]/user-detail-actions.tsx` |
| `app.temporaryCredentialShownOnce` | This password is shown once. Hand it to the user in person — it will not be shown again. | `app/(app)/main-management/users/[id]/user-detail-actions.tsx` |
| `app.todayInEthiopianCalendar` | Today | `components/app-shell/topbar.tsx` |
| `app.unauthenticated` | Your session has ended. Sign in again. | `lib/auth/actions.ts`<br>`lib/profile/actions.ts` |
| `app.unsavedChangesBody` | Changes you made will not be saved. | `app/(app)/profile/profile-tabs.tsx` |
| `app.welcomeBack` | Welcome back | `app/(auth)/sign-in/sign-in-form.tsx` |
