# PrepMDCAT Smart LMS

Static HTML/CSS/Vanilla JS frontend + Firebase Auth, Firestore and Storage. No Vite build step.

## Bundle catalogue
| Programme | Regular fee | With valid Ambassador code | Included
|---|---:|---:|---|
| MAX BUNDLE | PKR 4,000 | PKR 1,999 | Topper Notes, Shortlistings, Notes Slides, Mindmaps |
| INFINITY BUNDLE | PKR 5,000 | PKR 2,999 | Test Series, Question Bank |
| INFINITY PRO BUNDLE | PKR 10,000 | PKR 5,999 | Everything in MAX + INFINITY + accountability |
| ACCOUNTABILITY PROGRAMME | PKR 2,000/month | — | Daily Check-Ins, Accountability, Focus Group, Personal Mentorship, Progress Reviews |

## Main URLs
- `/` public site; `/register/`; `/sign-in/`
- `/lms/`; `/lms/notes/`; `/lms/resources/`; `/lms/questionbank/`; `/lms/tests/`; `/lms/accountability/`
- `/admin/`; `/teacher/`; `/ambassadors.html` and `/ambassadors/`
- `/courses/max-bundle/`, `/courses/infinity-bundle/`, `/courses/infinity-pro-bundle/`, `/courses/accountability-monthly/`

## Deploy backend
```bash
firebase use prep-mdcat-lms
firebase deploy --only firestore:rules,firestore:indexes,storage,functions
```
See `ADMIN_GUIDE.md`, `AMBASSADOR_PROMO_SYSTEM.md` and `FIREBASE_RULES_ONE_FILE.md`.


## Profile repair v8
See `PROFILE_REPAIR_GUIDE.md`. Deploy `functions:reconcileMyProfile` so verified-email legacy profiles can be moved to the active Auth UID. Free LMS access is now independent from paid bundle approval.
