# Payment slip and learning-file upload troubleshooting

## 1. Check the Firebase billing plan first

Cloud Storage for Firebase now requires the Firebase project to be on the Blaze pay-as-you-go plan. On Spark, Storage API requests can fail with HTTP 402 or 403. New default buckets are named `<PROJECT_ID>.firebasestorage.app`. This is a project-owner infrastructure requirement; students can still use Free accounts without paying for a course. No-cost usage may be available on Blaze, but the bucket location and usage affect charges. Set budget alerts before enabling billing.

Official details: https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024

## 2. Initialise the correct bucket

Firebase Console → Build → Storage → Get started. Confirm the default bucket is `prep-mdcat-lms.firebasestorage.app`. Publish the included `storage.rules`. The code explicitly initialises this bucket in `js/main.js`.

## 3. Apply CORS only if using an XML/direct browser endpoint or if diagnostics show a CORS error

The included `storage.cors.json` is in the JSON-array format required by `gcloud storage buckets update --cors-file`. From the project root, run:

```bash
gcloud storage buckets update gs://prep-mdcat-lms.firebasestorage.app --cors-file=storage.cors.json
```

It permits the deployed GitHub Pages origin and the listed local development origins, and includes `POST` and `PUT` for resumable upload requests. Google Cloud documents that `OPTIONS` is the browser preflight method and should not be listed in the CORS allowed-method array. The Firebase Storage SDK commonly uses the JSON API, whose CORS handling differs from the XML API; therefore CORS alone will not fix billing or Storage Rules errors.

## 4. Deploy the complete backend setup

```bash
firebase use prep-mdcat-lms
firebase deploy --only firestore:rules,firestore:indexes,storage,functions
```

The `syncAuthUsers` callable function is needed for the Admin “Sync Firebase Auth accounts” button. Cloud Functions deployment also requires a Blaze billing account. Only the verified owner `farhanalipervez@gmail.com` can call it.

## 5. Identify the exact Storage failure

The app now logs `code`, `message`, `serverResponse`, bucket, project, file path and origin in the browser console. Common causes:

- `storage/unauthorized`: publish the new `storage.rules`; confirm the signed-in user and file path match.
- `storage/unauthenticated`: sign in again.
- `storage/bucket-not-found`: initialise Storage and confirm the bucket name.
- HTTP 402/403 or billing-account error: enable Blaze and confirm the billing account is active.
- Network/CORS: confirm the deployed origin and apply CORS if the endpoint requires it.

Payment slips are private under `payment-slips/{uid}/...`; do not make the bucket public.
