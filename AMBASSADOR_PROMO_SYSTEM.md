# Ambassador & Promo Code System

## Admin setup
1. Open Admin → Accounts.
2. Select the user and set role to **Ambassador** and status to **Approved**.
3. Open Admin → Ambassadors & Promos.
4. Generate a code with a prefix, applicable bundles, usage limit and optional expiry.
5. Share the generated code with the ambassador.

## Ambassador view
Approved ambassadors sign in at `/ambassadors.html` (or `/ambassadors/`). They can view only their own codes and approved referrals, copy codes, view bundle scope and see successful-use counts.

## Promo price catalogue
- MAX BUNDLE: PKR 4,000 regular; PKR 1,999 after a valid code.
- INFINITY BUNDLE: PKR 5,000 regular; PKR 2,999 after a valid code.
- INFINITY PRO BUNDLE: PKR 10,000 regular; PKR 5,999 after a valid code.
- ACCOUNTABILITY PROGRAMME: PKR 2,000 per month; no bundle promo code.

The promo code is validated by `validatePromoCode` (Cloud Function). Payment approval is handled by `reviewPayment`. A referral is counted only after Admin approves the JazzCash payment, preventing unverified/pending submissions from inflating successful conversion analytics.

## Analytics
Admin sees approved ambassadors, active codes, redemption counts, attributed revenue, each successful student referral, bundle, paid amount and discount. Each ambassador sees only their own assigned codes and approved referrals. No commission or payout calculation is assumed; configure a commission policy separately if required.

## Attribution and reporting
A promo code validation is not counted as a successful referral. A sale appears in both Admin and Ambassador analytics only after the owner/admin approves the matching JazzCash payment. The report includes the referred student's name, email, phone, bundle, paid amount, base price, savings and date. Pending or rejected transactions are excluded.

## Security
Promo code creation and payment review are Cloud Functions using Firebase Admin SDK. Clients cannot create or edit promo-code records or redemption records directly. Deploy Firestore Rules, indexes and Functions before enabling the workflow.
