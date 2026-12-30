# PrepMDCAT Profile Repair v8

## What this fixes
- If an Auth user was deleted and recreated, Firebase may assign a new UID while the old `users/{oldUid}` document remains. The same email can therefore appear approved in Firestore while the currently signed-in UID resolves to another profile.
- A callable function, `reconcileMyProfile`, checks only the currently signed-in, email-verified address and safely copies the strongest approved profile matching that exact email to `users/{currentAuthUid}`.
- Student account approval is separate from paid-bundle entitlement. Students get the Free LMS; paid bundle files stay locked until their matching payment is approved.
- A visible **Refresh account access** button is available on the account review screen.

## Deploy required Firebase pieces
Run from the extracted project root:

```bash
firebase use prep-mdcat-lms
firebase deploy --only functions:reconcileMyProfile,firestore:rules,firestore:indexes
```

If you also need Storage rules (for uploads), deploy them separately:

```bash
firebase deploy --only storage
```

Cloud Functions deployment requires the Firebase project to be on Blaze billing. The function uses `asia-south1`, matching the app's configured Functions region.

## After deployment
1. Sign out of PrepMDCAT.
2. Sign in again using the exact email shown on the existing Firestore profile.
3. The app calls `reconcileMyProfile` on sign-in.
4. If the account review card remains visible, click **Refresh account access**.
5. For an Admin account, open `/admin/` for the Admin control room. `/lms/` intentionally opens the Student workspace preview for Admins.

## Security
- Profile migration requires a signed-in Firebase Auth account with `email_verified == true`.
- Only Firestore profile documents whose `email` exactly matches the verified Auth email are considered.
- The primary owner remains exclusively `farhanalipervez@gmail.com`.
- The callable uses Firebase Admin SDK; no client can promote itself by editing browser state.
- Student Free access is not equivalent to a paid bundle. Package entitlements remain separately controlled by the payment approval workflow.

## If the wrong email appears
Compare the Firebase Authentication user's UID with the Firestore document ID. A matching email with a different UID is the legacy-profile case this function is designed to repair. Do not manually change the Auth UID.
