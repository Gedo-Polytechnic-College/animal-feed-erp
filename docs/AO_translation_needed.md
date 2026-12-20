# Afaan Oromoo translation needed

8 string(s) are not covered by the approved 370-term sheet (docs/UI_Terms_Afaan_Oromoo.xlsx) and have no Afaan Oromoo translation yet. They currently display in English even when AO is selected.

Once translated, add the Afaan Oromoo text under the matching key in `messages/overrides.om.json`, then run `npm run i18n:generate`.

Regenerate this file with `npm run i18n:translation-doc` whenever new untranslated strings are added.

| Key | English text | Where used |
| --- | --- | --- |
| `app.currentPasswordIncorrect` | Current password is not correct. | `lib/profile/actions.ts` |
| `app.currentPasswordRequiredForEmailChange` | Enter your current password to change your email address. | `lib/profile/actions.ts` |
| `app.emailChangeConfirmationSent` | Check your new email address for a confirmation link. | `app/(app)/profile/profile-tabs.tsx` |
| `app.emailChangeRequestSent` | Email change requested. It becomes real once the user confirms the new address. | `app/(app)/main-management/users/[id]/user-detail-actions.tsx` |
| `app.invalidEmailAddress` | Enter a valid email address. | `lib/admin/actions.ts` |
| `app.requestEmailChange` | Request email change | `app/(app)/main-management/users/[id]/user-detail-actions.tsx` |
| `app.requestEmailChangeExplanation` | Sends a confirmation link to the new address. The email only becomes real once that link is opened. | `app/(app)/main-management/users/[id]/user-detail-actions.tsx` |
| `app.useYourOwnProfileToChangeYourEmail` | Use your own Profile page to change your own email address. | `lib/admin/actions.ts` |
