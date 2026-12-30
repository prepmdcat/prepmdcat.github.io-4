# PrepMDCAT Firebase Rules — Combined Reference

This single reference file contains both rulesets. **Firebase requires them to be published separately**: copy section 1 into Firestore Rules and section 2 into Storage Rules, or deploy the two source files with Firebase CLI.

## 1. Firestore Rules (`firestore.rules`)
```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    function profilePath(uid) { return /databases/$(database)/documents/users/$(uid); }
    function hasProfile() { return signedIn() && exists(profilePath(request.auth.uid)); }
    function profile() { return get(profilePath(request.auth.uid)).data; }

    // Owner identity is verified by Firebase Authentication, not by editable profile fields.
    function isOwner() {
      return signedIn()
        && request.auth.token.email == 'farhanalipervez@gmail.com'
        && request.auth.token.email_verified == true;
    }
    function isAdmin() {
      return isOwner() || (hasProfile()
        && profile().role == 'admin'
        && profile().approvalStatus == 'approved');
    }
    function isTeacher() {
      return hasProfile() && profile().role == 'teacher'
        && profile().approvalStatus == 'approved';
    }
    function isAmbassador() {
      return hasProfile() && profile().role == 'ambassador'
        && profile().approvalStatus == 'approved';
    }
    function isStudent() {
      return hasProfile() && profile().role == 'student'
        && profile().approvalStatus == 'approved';
    }
    function isApproved() { return isAdmin() || isTeacher() || isStudent() || isAmbassador(); }
    function hasPackageAccess(packageId) {
      return isStudent() && (
        (packageId != 'accountability-monthly' && (
          profile().activePackageId == packageId
          || (('activePackageIds' in profile()) && packageId in profile().activePackageIds)
          || (profile().activePackageId == 'infinity-pro-bundle'
            && packageId in ['max-bundle', 'infinity-bundle', 'infinity-pro-bundle'])
        ))
        || (packageId == 'accountability-monthly' && (
          profile().activePackageId == 'infinity-pro-bundle'
          || (('activePackageIds' in profile()) && 'infinity-pro-bundle' in profile().activePackageIds)
          || ((profile().activePackageId == 'accountability-monthly'
            || (('activePackageIds' in profile()) && 'accountability-monthly' in profile().activePackageIds))
            && ('accountabilityExpiresAt' in profile())
            && profile().accountabilityExpiresAt > request.time)
        ))
      );
    }
    function hasAccountabilityAccess() {
      return isStudent() && (
        profile().activePackageId == 'infinity-pro-bundle'
        || (('activePackageIds' in profile()) && 'infinity-pro-bundle' in profile().activePackageIds)
        || ((profile().activePackageId == 'accountability-monthly'
          || (('activePackageIds' in profile()) && 'accountability-monthly' in profile().activePackageIds))
          && ('accountabilityExpiresAt' in profile())
          && profile().accountabilityExpiresAt > request.time)
      );
    }
    function canReadPublished(data) {
      return isAdmin() || isTeacher() || (isStudent()
        && data.published == true
        && ((data.accessLevel == 'free')
          || (data.accessLevel == 'package' && data.packageId is string && hasPackageAccess(data.packageId))));
    }
    function validLearningItem(data) {
      return data.title is string && data.title.size() > 0 && data.title.size() <= 160
        && data.createdBy == request.auth.uid
        && data.accessLevel in ['free', 'package']
        && data.published is bool;
    }
    function testPath(testId) {
      return /databases/$(database)/documents/tests/$(testId);
    }
    function validAttemptTestLink() {
      return isAdmin()
        || (request.resource.data.testId == 'smart-practice'
          && request.resource.data.teacherId == '')
        || (exists(testPath(request.resource.data.testId))
          && get(testPath(request.resource.data.testId)).data.published == true
          && get(testPath(request.resource.data.testId)).data.createdBy == request.resource.data.teacherId);
    }

    match /users/{userId} {
      allow create: if signedIn() && request.auth.uid == userId
        && request.resource.data.uid == userId
        && request.resource.data.email == request.auth.token.email
        && request.resource.data.keys().hasOnly([
          'uid', 'fullName', 'displayName', 'email', 'phone', 'role',
          'approvalStatus', 'immutableOwner', 'selectedPackageId', 'activePackageId', 'activePackageIds', 'paymentStatus', 'createdAt', 'updatedAt'
        ])
        && ((isOwner() && request.resource.data.role == 'owner'
            && request.resource.data.approvalStatus == 'approved'
            && request.resource.data.immutableOwner == true)
          || (request.resource.data.role == 'student'
            && request.resource.data.approvalStatus == 'pending'
            && (!('immutableOwner' in request.resource.data)
              || request.resource.data.immutableOwner == false))
          || (request.resource.data.role == 'student'
            && request.resource.data.approvalStatus == 'approved'
            && request.resource.data.selectedPackageId == 'free'
            && request.resource.data.activePackageId == 'free'
            && request.resource.data.paymentStatus == 'not-required'
            && (!('immutableOwner' in request.resource.data)
              || request.resource.data.immutableOwner == false)));

      allow get: if signedIn() && (request.auth.uid == userId || isAdmin());
      allow list: if isAdmin();

      // Admins can assign Student/Teacher/Admin roles. The primary owner cannot be demoted,
      // suspended, deleted or replaced by a client-side account.
      allow update: if isAdmin()
          && resource.data.immutableOwner != true
          && resource.data.email != 'farhanalipervez@gmail.com'
          && request.resource.data.email == resource.data.email
          && request.resource.data.role in ['student', 'teacher', 'admin', 'ambassador']
          && (request.resource.data.role != 'admin' || isOwner())
          && request.resource.data.approvalStatus in ['pending', 'approved', 'suspended']
        || (isOwner() && request.auth.uid == userId
          && request.resource.data.email == request.auth.token.email
          && request.resource.data.uid == userId
          && request.resource.data.role == 'owner'
          && request.resource.data.approvalStatus == 'approved'
          && request.resource.data.immutableOwner == true)
        || (signedIn() && request.auth.uid == userId
          && request.resource.data.role == resource.data.role
          && request.resource.data.approvalStatus == resource.data.approvalStatus
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly([
            'fullName', 'displayName', 'phone', 'photoURL', 'updatedAt', 'selectedPackageId', 'paymentStatus'
          ])
          && request.resource.data.activePackageId == resource.data.activePackageId
          && request.resource.data.paymentStatus in ['not-required', 'pending', 'approved']
          && (!('selectedPackageId' in request.resource.data) || request.resource.data.selectedPackageId is string))
        || (signedIn() && request.auth.uid == userId
          && resource.data.role == 'student'
          && resource.data.approvalStatus == 'pending'
          && request.resource.data.role == 'student'
          && request.resource.data.approvalStatus == 'approved'
          && request.resource.data.activePackageId == 'free'
          && request.resource.data.paymentStatus in ['not-required', 'pending']
          && request.resource.data.selectedPackageId is string
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly([
            'approvalStatus', 'activePackageId', 'selectedPackageId', 'paymentStatus', 'fullName', 'displayName', 'phone', 'updatedAt'
          ]));
      allow delete: if isAdmin()
        && resource.data.immutableOwner != true
        && resource.data.email != 'farhanalipervez@gmail.com';
    }

    match /packages/{packageId} {
      allow read: if isAdmin() || resource.data.published == true;
      allow create, update, delete: if isAdmin();
    }

    match /notes/{noteId} {
      allow read: if canReadPublished(resource.data)
        || (isTeacher() && resource.data.createdBy == request.auth.uid);
      allow create: if (isAdmin() || isTeacher()) && validLearningItem(request.resource.data);
      allow update: if isAdmin() || (isTeacher()
        && resource.data.createdBy == request.auth.uid
        && request.resource.data.createdBy == resource.data.createdBy
        && request.resource.data.accessLevel in ['free', 'package']
        && request.resource.data.published is bool);
      allow delete: if isAdmin() || (isTeacher() && resource.data.createdBy == request.auth.uid);
    }

    match /resources/{resourceId} {
      allow read: if canReadPublished(resource.data)
        || (isTeacher() && resource.data.createdBy == request.auth.uid);
      allow create: if (isAdmin() || isTeacher()) && validLearningItem(request.resource.data);
      allow update: if isAdmin() || (isTeacher()
        && resource.data.createdBy == request.auth.uid
        && request.resource.data.createdBy == resource.data.createdBy
        && request.resource.data.accessLevel in ['free', 'package']
        && request.resource.data.published is bool);
      allow delete: if isAdmin() || (isTeacher() && resource.data.createdBy == request.auth.uid);
    }

    match /questions/{questionId} {
      allow read: if canReadPublished(resource.data)
        || (isTeacher() && resource.data.createdBy == request.auth.uid);
      allow create: if (isAdmin() || isTeacher())
        && request.resource.data.createdBy == request.auth.uid
        && request.resource.data.question is string
        && request.resource.data.question.size() > 0
        && request.resource.data.options is list
        && request.resource.data.options.size() == 4
        && request.resource.data.correctIndex is int
        && request.resource.data.correctIndex >= 0
        && request.resource.data.correctIndex <= 3
        && request.resource.data.accessLevel in ['free', 'package']
        && (request.resource.data.accessLevel == 'free' || (request.resource.data.packageId is string && request.resource.data.packageId.size() > 0));
      allow update: if isAdmin() || (isTeacher()
        && resource.data.createdBy == request.auth.uid
        && request.resource.data.createdBy == resource.data.createdBy);
      allow delete: if isAdmin() || (isTeacher() && resource.data.createdBy == request.auth.uid);
    }

    match /tests/{testId} {
      allow read: if canReadPublished(resource.data)
        || (isTeacher() && resource.data.createdBy == request.auth.uid);
      allow create: if (isAdmin() || isTeacher())
        && request.resource.data.createdBy == request.auth.uid
        && request.resource.data.title is string
        && request.resource.data.questionIds is list
        && request.resource.data.duration is int
        && request.resource.data.duration > 0
        && request.resource.data.accessLevel in ['free', 'package'];
      allow update: if isAdmin() || (isTeacher()
        && resource.data.createdBy == request.auth.uid
        && request.resource.data.createdBy == resource.data.createdBy);
      allow delete: if isAdmin() || (isTeacher() && resource.data.createdBy == request.auth.uid);
    }

    match /attempts/{attemptId} {
      allow create: if (isStudent() || isAdmin())
        && request.resource.data.studentId == request.auth.uid
        && request.resource.data.testId is string
        && request.resource.data.score is int
        && request.resource.data.score >= 0
        && request.resource.data.totalQuestions is int
        && request.resource.data.totalQuestions > 0
        && request.resource.data.score <= request.resource.data.totalQuestions
        && request.resource.data.percentage is int
        && request.resource.data.percentage >= 0
        && request.resource.data.percentage <= 100
        && request.resource.data.review is list
        && validAttemptTestLink();
      allow get, list: if isAdmin()
        || (isStudent() && resource.data.studentId == request.auth.uid)
        || (isTeacher() && resource.data.teacherId == request.auth.uid);
      allow update: if false;
      allow delete: if isAdmin() || (isStudent() && resource.data.studentId == request.auth.uid);
    }

    match /paymentSubmissions/{paymentId} {
      allow create: if signedIn()
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.email == request.auth.token.email
        && request.resource.data.status == 'pending'
        && request.resource.data.paymentMethod == 'JazzCash'
        && request.resource.data.receiverName == 'ALI HASSAN'
        && request.resource.data.receiverNumber == '03080001981'
        && request.resource.data.payerName is string && request.resource.data.payerName.size() > 0
        && request.resource.data.transactionId is string && request.resource.data.transactionId.size() > 0
        && request.resource.data.amount is number && request.resource.data.amount > 0
        && request.resource.data.packageId is string && request.resource.data.packageId.size() > 0
        && request.resource.data.slipPath is string && request.resource.data.slipPath.matches('payment-slips/' + request.auth.uid + '/.*');
      allow get, list: if isAdmin() || (signedIn() && resource.data.uid == request.auth.uid);
      allow update: if isAdmin()
        && request.resource.data.uid == resource.data.uid
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'reviewedBy', 'reviewedAt'])
        && request.resource.data.status in ['approved', 'rejected']
        && request.resource.data.reviewedBy == request.auth.uid;
      allow delete: if isAdmin();
    }

    match /ambassadors/{ambassadorUid} {
      allow get: if isAdmin() || (signedIn() && request.auth.uid == ambassadorUid && isAmbassador());
      allow list: if isAdmin();
      allow create, update: if isAdmin()
        && request.resource.data.uid == ambassadorUid;
      allow delete: if isAdmin();
    }

    match /promoCodes/{codeId} {
      allow get, list: if isAdmin() || (signedIn() && isAmbassador() && resource.data.ambassadorUid == request.auth.uid);
      // Promo codes are minted by a callable Cloud Function using the Admin SDK.
      allow create: if false;
      allow update: if isAdmin()
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['active', 'updatedAt', 'disabledBy'])
        && request.resource.data.active is bool;
      allow delete: if false;
    }

    match /promoRedemptions/{redemptionId} {
      allow get, list: if isAdmin() || (signedIn() && isAmbassador() && resource.data.ambassadorUid == request.auth.uid);
      // A redemption is recorded exactly once by the payment-review Cloud Function.
      allow create, update, delete: if false;
    }

    match /accountabilityRequests/{requestId} {
      allow create: if hasAccountabilityAccess()
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.type in ['focus-group', 'personal-mentorship']
        && request.resource.data.status == 'pending'
        && request.resource.data.preferredSlot is string
        && request.resource.data.preferredSlot.size() <= 40
        && request.resource.data.message is string
        && request.resource.data.message.size() <= 700;
      allow get, list: if isAdmin() || (signedIn() && isStudent() && resource.data.uid == request.auth.uid);
      allow update: if isAdmin()
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'reviewedBy', 'reviewedAt', 'updatedAt'])
        && request.resource.data.status in ['pending', 'contacted', 'scheduled', 'completed', 'declined']
        && request.resource.data.reviewedBy == request.auth.uid;
      allow delete: if isAdmin();
    }

    match /accountabilityCheckIns/{checkInId} {
      allow create, update: if hasAccountabilityAccess()
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.dateKey is string
        && request.resource.data.dateKey.size() == 10
        && request.resource.data.goals is string
        && request.resource.data.goals.size() <= 1000
        && request.resource.data.studyHours is number
        && request.resource.data.studyHours >= 0
        && request.resource.data.studyHours <= 24
        && request.resource.data.focus is string
        && request.resource.data.focus.size() <= 1000;
      allow get, list: if isAdmin() || isTeacher() || (signedIn() && isStudent() && resource.data.uid == request.auth.uid);
      allow delete: if isAdmin();
    }

    match /settings/{settingId} {
      allow read: if settingId == 'maintenance';
      allow create, update: if isAdmin() && settingId == 'maintenance';
      allow delete: if isAdmin() && settingId == 'maintenance';
    }

    match /notifications/{notificationId} {
      allow read: if isAdmin() || (signedIn() && resource.data.recipientId == request.auth.uid);
      allow create: if isAdmin()
        && request.resource.data.createdBy == request.auth.uid
        && request.resource.data.recipientId is string
        && request.resource.data.title is string
        && request.resource.data.message is string;
      allow update: if isAdmin() || (signedIn()
        && resource.data.recipientId == request.auth.uid
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['read'])
        && request.resource.data.read is bool);
      allow delete: if isAdmin();
    }

    // Deny every unspecified collection by default.
    match /{document=**} { allow read, write: if false; }
  }
}
```

## 2. Storage Rules (`storage.rules`)
```javascript
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    function signedIn() { return request.auth != null; }
    function userDocPath(uid) { return /databases/(default)/documents/users/$(uid); }
    function hasUserProfile() { return signedIn() && firestore.exists(userDocPath(request.auth.uid)); }
    function userProfile() { return firestore.get(userDocPath(request.auth.uid)).data; }
    function isOwner() { return signedIn() && request.auth.token.email == 'farhanalipervez@gmail.com' && request.auth.token.email_verified == true; }
    function isAdmin() { return isOwner() || (hasUserProfile() && userProfile().role == 'admin' && userProfile().approvalStatus == 'approved'); }
    function isTeacher() { return hasUserProfile() && userProfile().role == 'teacher' && userProfile().approvalStatus == 'approved'; }
    function isStudent() { return hasUserProfile() && userProfile().role == 'student' && userProfile().approvalStatus == 'approved'; }
    function hasAccountabilityAccess() {
      return isStudent() && (
        userProfile().activePackageId == 'infinity-pro-bundle'
        || (('activePackageIds' in userProfile()) && 'infinity-pro-bundle' in userProfile().activePackageIds)
        || ((userProfile().activePackageId == 'accountability-monthly'
          || (('activePackageIds' in userProfile()) && 'accountability-monthly' in userProfile().activePackageIds))
          && ('accountabilityExpiresAt' in userProfile())
          && userProfile().accountabilityExpiresAt > request.time)
      );
    }
    function hasPackage(packageId) {
      return isStudent() && (
        (packageId != 'accountability-monthly' && (
          userProfile().activePackageId == packageId
          || (('activePackageIds' in userProfile()) && packageId in userProfile().activePackageIds)
          || (userProfile().activePackageId == 'infinity-pro-bundle' && packageId in ['max-bundle', 'infinity-bundle', 'infinity-pro-bundle'])
        ))
        || (packageId == 'accountability-monthly' && hasAccountabilityAccess())
      );
    }
    function validSlip() { return request.resource.size > 0 && request.resource.size <= 8 * 1024 * 1024 && (request.resource.contentType.matches('image/.*') || request.resource.contentType == 'application/pdf'); }
    function validLearningFile() { return request.resource.size > 0 && request.resource.size <= 30 * 1024 * 1024 && (request.resource.contentType == 'application/pdf' || request.resource.contentType == 'text/plain' || request.resource.contentType == 'text/csv' || request.resource.contentType == 'application/csv' || request.resource.contentType == 'application/msword' || request.resource.contentType == 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || request.resource.contentType == 'application/vnd.ms-powerpoint' || request.resource.contentType == 'application/vnd.openxmlformats-officedocument.presentationml.presentation' || request.resource.contentType == 'application/vnd.ms-excel' || request.resource.contentType == 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' || request.resource.contentType.matches('image/.*')); }
    function canReadLearningFile() { return isAdmin() || isTeacher() || (isStudent() && resource.metadata.accessLevel == 'free') || (isStudent() && resource.metadata.accessLevel == 'package' && hasPackage(resource.metadata.packageId)); }

    // A student can upload only to their own private payment folder. Admins can read slips.
    match /payment-slips/{userId}/{fileName} {
      allow create, update: if signedIn() && request.auth.uid == userId && validSlip();
      allow get, list: if isAdmin() || (signedIn() && request.auth.uid == userId);
      allow delete: if isAdmin() || (signedIn() && request.auth.uid == userId);
    }

    // Admin/Teacher uploads are stored under their own UID; access metadata remains private.
    match /uploads/{userId}/{fileName} {
      allow create, update: if signedIn() && request.auth.uid == userId && (isAdmin() || isTeacher()) && validLearningFile() && request.resource.metadata.accessLevel in ['free', 'package'] && (request.resource.metadata.accessLevel == 'free' || (request.resource.metadata.packageId is string && request.resource.metadata.packageId.size() > 0));
      allow get, list: if canReadLearningFile();
      allow delete: if signedIn() && request.auth.uid == userId && (isAdmin() || isTeacher());
    }
    match /{allPaths=**} { allow read, write: if false; }
  }
}
```
