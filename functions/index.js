const crypto = require("crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue, Timestamp } = require("firebase-admin/firestore");

initializeApp();
const db = getFirestore();
const OWNER_EMAIL = "farhanalipervez@gmail.com";
const CATALOG = {
  "max-bundle": { title: "MAX BUNDLE", basePrice: 4000, promoPrice: 1999 },
  "infinity-bundle": { title: "INFINITY BUNDLE", basePrice: 5000, promoPrice: 2999 },
  "infinity-pro-bundle": { title: "INFINITY PRO BUNDLE", basePrice: 10000, promoPrice: 5999 },
  "accountability-monthly": { title: "ACCOUNTABILITY PROGRAMME", basePrice: 2000, promoPrice: 0 }
};

async function requireAdmin(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to continue.");
  const email = String(request.auth.token.email || "").toLowerCase();
  if (email === OWNER_EMAIL && request.auth.token.email_verified === true) return request.auth.uid;
  const snap = await db.collection("users").doc(request.auth.uid).get();
  const data = snap.data() || {};
  if (data.role !== "admin" || data.approvalStatus !== "approved") {
    throw new HttpsError("permission-denied", "Only an approved PrepMDCAT admin can perform this action.");
  }
  return request.auth.uid;
}

function safePrefix(value) {
  return String(value || "PREP").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) || "PREP";
}


// Reconcile a verified Firebase Auth identity with legacy Firestore profile documents.
// This repairs the common case where an Auth user was deleted/recreated: the email is
// unchanged but Firebase assigned a new UID, leaving the approved role on users/{oldUid}.
exports.reconcileMyProfile = onCall({ region: "asia-south1", maxInstances: 10 }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to refresh your PrepMDCAT account.");
  const email = String(request.auth.token.email || "").trim().toLowerCase();
  if (!email || request.auth.token.email_verified !== true) {
    throw new HttpsError("permission-denied", "Verify this email address before syncing its PrepMDCAT profile.");
  }

  const uid = request.auth.uid;
  const userRef = db.collection("users").doc(uid);
  const currentSnap = await userRef.get();
  const current = currentSnap.exists ? (currentSnap.data() || {}) : {};

  // Only exact, verified-email matches are considered. The callable never searches by name/phone.
  const matchesSnap = await db.collection("users").where("email", "==", email).limit(20).get();
  const candidates = [];
  matchesSnap.docs.forEach((docSnap) => {
    const data = docSnap.data() || {};
    if (String(data.email || "").trim().toLowerCase() !== email) return;
    candidates.push({ uid: docSnap.id, data });
  });
  if (currentSnap.exists && !candidates.some((item) => item.uid === uid)) {
    candidates.push({ uid, data: current });
  }

  const roleRank = (data) => {
    const role = String(data.role || "student").toLowerCase();
    if (email === OWNER_EMAIL && role === "owner" && data.immutableOwner === true) return 100;
    if (role === "admin" && data.approvalStatus === "approved") return 50;
    if (role === "teacher" && data.approvalStatus === "approved") return 40;
    if (role === "ambassador" && data.approvalStatus === "approved") return 30;
    if (role === "student" && data.approvalStatus === "approved") return 20;
    if (role === "student") return 10;
    return 0;
  };

  candidates.sort((a, b) => roleRank(b.data) - roleRank(a.data) || (a.uid === uid ? -1 : 1));
  const source = candidates[0]?.data || current;
  const sourceRole = String(source.role || "student").toLowerCase();
  const sourceIsApproved = source.approvalStatus === "approved";
  const isPrimaryOwner = email === OWNER_EMAIL;

  // Keep current personal details where present, but restore the highest trusted role and
  // package entitlements from a previous profile belonging to this exact verified email.
  const merged = { ...source, ...current };
  const accessSource = source;
  const allowedRoles = ["admin", "teacher", "ambassador", "student"];
  let role = allowedRoles.includes(sourceRole) ? sourceRole : "student";
  let approvalStatus = source.approvalStatus || "approved";

  if (isPrimaryOwner) {
    role = "owner";
    approvalStatus = "approved";
    merged.immutableOwner = true;
  } else {
    // Owner status is permanently tied to the configured primary owner email.
    if (role === "owner") role = "student";
    merged.immutableOwner = false;
    if (role === "student" && approvalStatus !== "suspended") {
      // A student account itself is free/approved; only its paid bundle stays locked pending review.
      approvalStatus = "approved";
    }
  }

  const selectedPackageId = String(
    current.selectedPackageId || accessSource.selectedPackageId || "free"
  );
  const activePackageIds = [...new Set([
    ...(Array.isArray(accessSource.activePackageIds) ? accessSource.activePackageIds : []),
    ...(Array.isArray(current.activePackageIds) ? current.activePackageIds : [])
  ])];
  let activePackageId = current.activePackageId || accessSource.activePackageId || "free";
  let paymentStatus = current.paymentStatus || accessSource.paymentStatus || "not-required";

  if (role === "student") {
    if (selectedPackageId === "free") {
      activePackageId = "free";
      paymentStatus = "not-required";
    } else if (activePackageId !== selectedPackageId && paymentStatus !== "approved") {
      activePackageId = "free";
      if (!["pending", "rejected"].includes(paymentStatus)) paymentStatus = "pending";
    }
  }

  const result = {
    ...merged,
    uid,
    email,
    role,
    approvalStatus,
    selectedPackageId,
    activePackageId,
    activePackageIds,
    paymentStatus,
    fullName: current.fullName || accessSource.fullName || request.auth.token.name || email.split("@")[0],
    displayName: current.displayName || accessSource.displayName || request.auth.token.name || "",
    phone: current.phone || accessSource.phone || "",
    updatedAt: FieldValue.serverTimestamp(),
    profileReconciledAt: FieldValue.serverTimestamp(),
    profileReconciledFrom: candidates.filter((item) => item.uid !== uid).map((item) => item.uid)
  };
  if (!currentSnap.exists) result.createdAt = FieldValue.serverTimestamp();

  await userRef.set(result, { merge: true });
  return {
    ok: true,
    uid,
    role,
    approvalStatus,
    selectedPackageId,
    activePackageId,
    migratedLegacyProfiles: candidates.filter((item) => item.uid !== uid).length
  };
});


exports.syncAuthUsers = onCall({ region: "asia-south1", timeoutSeconds: 300, memory: "512MiB", maxInstances: 2 }, async (request) => {
  const callerEmail = String(request.auth?.token?.email || "").toLowerCase();
  const verified = request.auth?.token?.email_verified === true;
  if (!request.auth || callerEmail !== OWNER_EMAIL || !verified) {
    throw new HttpsError("permission-denied", "Only the verified permanent PrepMDCAT owner can synchronise Firebase Auth accounts.");
  }
  let pageToken; let scanned = 0; let created = 0;
  do {
    const page = await getAuth().listUsers(1000, pageToken);
    scanned += page.users.length;
    for (let offset = 0; offset < page.users.length; offset += 200) {
      const group = page.users.slice(offset, offset + 200);
      const refs = group.map(user => db.collection("users").doc(user.uid));
      const docs = refs.length ? await db.getAll(...refs) : [];
      const batch = db.batch(); let batchCreates = 0;
      docs.forEach((snap, i) => {
        if (snap.exists) return;
        const user = group[i];
        const isOwner = String(user.email || "").toLowerCase() === OWNER_EMAIL && user.emailVerified === true;
        batch.create(refs[i], {
          uid: user.uid, fullName: user.displayName || (user.email || "student").split("@")[0],
          displayName: user.displayName || "", email: user.email || "", phone: user.phoneNumber || "",
          role: isOwner ? "owner" : "student", approvalStatus: "approved", immutableOwner: isOwner,
          selectedPackageId: isOwner ? "" : "free", activePackageId: isOwner ? "" : "free", activePackageIds: [],
          paymentStatus: isOwner ? "owner-verification" : "not-required",
          authProvider: user.providerData.map(p => p.providerId), authCreatedAt: user.metadata.creationTime || "",
          createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), syncedFromAuth: true
        });
        created++; batchCreates++;
      });
      if (batchCreates) await batch.commit();
    }
    pageToken = page.pageToken;
  } while (pageToken);
  return { scanned, created };
});

exports.createPromoCode = onCall({ region: "asia-south1", maxInstances: 10 }, async (request) => {
  const adminUid = await requireAdmin(request);
  const ambassadorUid = String(request.data?.ambassadorUid || "").trim();
  const packageIds = [...new Set((Array.isArray(request.data?.packageIds) ? request.data.packageIds : []).map(String))];
  const usageLimit = Math.floor(Number(request.data?.usageLimit || 100));
  const prefix = safePrefix(request.data?.prefix);
  const expiresInput = String(request.data?.expiresAt || "");
  if (!ambassadorUid) throw new HttpsError("invalid-argument", "Select an ambassador.");
  if (!packageIds.length || packageIds.some(id => !["max-bundle", "infinity-bundle", "infinity-pro-bundle"].includes(id))) {
    throw new HttpsError("invalid-argument", "Select one or more valid bundle packages.");
  }
  if (!Number.isInteger(usageLimit) || usageLimit < 1 || usageLimit > 10000) {
    throw new HttpsError("invalid-argument", "Usage limit must be between 1 and 10,000.");
  }
  const ambassadorSnap = await db.collection("users").doc(ambassadorUid).get();
  const ambassador = ambassadorSnap.data() || {};
  if (!ambassadorSnap.exists || ambassador.role !== "ambassador" || ambassador.approvalStatus !== "approved") {
    throw new HttpsError("failed-precondition", "The selected ambassador account is not approved.");
  }
  let expiresAt = null;
  if (expiresInput) {
    const date = new Date(`${expiresInput}T23:59:59.999`);
    if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) throw new HttpsError("invalid-argument", "Expiry date must be in the future.");
    expiresAt = Timestamp.fromDate(date);
  }
  let code = "";
  for (let attempt = 0; attempt < 8; attempt++) {
    code = `${prefix}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const existing = await db.collection("promoCodes").doc(code).get();
    if (!existing.exists) break;
    code = "";
  }
  if (!code) throw new HttpsError("aborted", "Could not generate a unique code. Try again.");
  await db.collection("promoCodes").doc(code).create({
    code, ambassadorUid, ambassadorName: ambassador.fullName || ambassador.displayName || "Ambassador",
    ambassadorEmail: ambassador.email || "", packageIds, active: true, usageLimit, usesCount: 0,
    totalRevenue: 0, totalDiscount: 0, expiresAt, createdBy: adminUid,
    createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    generationVersion: 1
  });
  return { code, ambassadorUid, packageIds, usageLimit, expiresAt: expiresAt ? expiresAt.toDate().toISOString() : null };
});

exports.validatePromoCode = onCall({ region: "asia-south1", maxInstances: 20 }, async (request) => {
  const code = String(request.data?.code || "").trim().toUpperCase();
  const packageId = String(request.data?.packageId || "").trim();
  if (!code || !packageId) throw new HttpsError("invalid-argument", "Enter a promo code and select a bundle.");
  const configured = CATALOG[packageId];
  if (!configured || !configured.promoPrice) throw new HttpsError("failed-precondition", "This programme does not have a promo-code offer.");
  const packageSnap = await db.collection("packages").doc(packageId).get();
  const packageData = packageSnap.exists ? packageSnap.data() : {};
  const basePrice = Number(packageData.basePrice || packageData.price || configured.basePrice);
  const promoPrice = Object.prototype.hasOwnProperty.call(packageData, "promoPrice") ? Number(packageData.promoPrice) : configured.promoPrice;
  if (!(basePrice > 0) || !(promoPrice > 0) || promoPrice >= basePrice) throw new HttpsError("failed-precondition", "This bundle currently has no valid promotional price.");
  const snap = await db.collection("promoCodes").doc(code).get();
  const promo = snap.data() || {};
  if (!snap.exists || promo.active !== true) throw new HttpsError("not-found", "This promo code is invalid or disabled.");
  if (!Array.isArray(promo.packageIds) || !promo.packageIds.includes(packageId)) throw new HttpsError("failed-precondition", "This code is not valid for the selected bundle.");
  if (promo.expiresAt?.toDate && promo.expiresAt.toDate().getTime() < Date.now()) throw new HttpsError("deadline-exceeded", "This promo code has expired.");
  if (Number(promo.usageLimit || 0) > 0 && Number(promo.usesCount || 0) >= Number(promo.usageLimit)) throw new HttpsError("resource-exhausted", "This promo code has reached its usage limit.");
  const ambassadorSnap = await db.collection("users").doc(String(promo.ambassadorUid || "")).get();
  const ambassador = ambassadorSnap.data() || {};
  if (!ambassadorSnap.exists || ambassador.role !== "ambassador" || ambassador.approvalStatus !== "approved") throw new HttpsError("failed-precondition", "This ambassador's account is not currently active.");
  if (request.auth?.uid && request.auth.uid === promo.ambassadorUid) throw new HttpsError("permission-denied", "An ambassador cannot redeem their own promo code.");
  return {
    code, promoCodeId: snap.id, ambassadorUid: promo.ambassadorUid || "",
    ambassadorName: promo.ambassadorName || "PrepMDCAT Ambassador", packageId,
    basePrice, finalPrice: promoPrice,
    discountAmount: basePrice - promoPrice
  };
});

exports.reviewPayment = onCall({ region: "asia-south1", maxInstances: 10 }, async (request) => {
  const reviewerUid = await requireAdmin(request);
  const paymentId = String(request.data?.paymentId || "").trim();
  const approved = request.data?.approved === true;
  if (!paymentId) throw new HttpsError("invalid-argument", "Payment ID is required.");
  const paymentRef = db.collection("paymentSubmissions").doc(paymentId);
  const snap = await paymentRef.get();
  if (!snap.exists) throw new HttpsError("not-found", "Payment submission was not found.");
  const payment = snap.data() || {};
  if (payment.status === (approved ? "approved" : "rejected")) return { alreadyReviewed: true, status: payment.status };
  if (payment.status !== "pending") throw new HttpsError("failed-precondition", "This payment is not pending review.");
  const packageId = String(payment.packageId || "");
  const configured = CATALOG[packageId];
  if (!configured) throw new HttpsError("failed-precondition", "The package on this payment is not in the current catalogue.");
  const userRef = db.collection("users").doc(String(payment.uid || ""));
  const codeRef = payment.promoCodeId ? db.collection("promoCodes").doc(String(payment.promoCodeId)) : null;
  const redemptionRef = db.collection("promoRedemptions").doc(paymentId);
  return db.runTransaction(async tx => {
    const freshPayment = await tx.get(paymentRef);
    if (!freshPayment.exists) throw new HttpsError("not-found", "Payment submission was not found.");
    const currentPayment = freshPayment.data() || {};
    if (currentPayment.status !== "pending") return { alreadyReviewed: true, status: currentPayment.status };
    if (!approved) {
      tx.update(paymentRef, { status: "rejected", reviewedBy: reviewerUid, reviewedAt: FieldValue.serverTimestamp() });
      return { status: "rejected" };
    }
    const [userSnap, packageSnap, codeSnap, redemptionSnap] = await Promise.all([
      tx.get(userRef), tx.get(db.collection("packages").doc(packageId)),
      codeRef ? tx.get(codeRef) : Promise.resolve(null), tx.get(redemptionRef)
    ]);
    if (!userSnap.exists) throw new HttpsError("not-found", "Student account profile was not found.");
    const user = userSnap.data() || {};
    const packageData = packageSnap.exists ? packageSnap.data() : {};
    const basePrice = Number(packageData.basePrice || packageData.price || configured.basePrice);
    let expectedAmount = basePrice;
    let promo = null;
    if (currentPayment.promoCodeId) {
      if (!codeSnap?.exists) throw new HttpsError("failed-precondition", "The promo code attached to this payment no longer exists.");
      promo = codeSnap.data() || {};
      if (promo.active !== true || !(promo.packageIds || []).includes(packageId)) throw new HttpsError("failed-precondition", "The promo code is no longer valid for this bundle.");
      if (String(promo.ambassadorUid || "") === String(currentPayment.uid || "")) throw new HttpsError("permission-denied", "An ambassador cannot approve their own referral.");
      const ambassadorSnap = await tx.get(db.collection("users").doc(String(promo.ambassadorUid || "")));
      const ambassador = ambassadorSnap.data() || {};
      if (!ambassadorSnap.exists || ambassador.role !== "ambassador" || ambassador.approvalStatus !== "approved") throw new HttpsError("failed-precondition", "The referring ambassador is no longer approved.");
      if (promo.expiresAt?.toDate && promo.expiresAt.toDate().getTime() < Date.now()) throw new HttpsError("deadline-exceeded", "The promo code expired before review.");
      if (Number(promo.usageLimit || 0) > 0 && Number(promo.usesCount || 0) >= Number(promo.usageLimit)) throw new HttpsError("resource-exhausted", "The promo code usage limit has been reached.");
      const configuredPromoPrice = Object.prototype.hasOwnProperty.call(packageData, "promoPrice") ? Number(packageData.promoPrice) : configured.promoPrice;
      if (!(configuredPromoPrice > 0) || configuredPromoPrice >= basePrice) throw new HttpsError("failed-precondition", "This bundle no longer has an active promotional price.");
      expectedAmount = configuredPromoPrice;
    }
    if (Number(currentPayment.amount) !== expectedAmount) throw new HttpsError("failed-precondition", `Payment amount must equal PKR ${expectedAmount}.`);
    const currentIds = Array.isArray(user.activePackageIds) ? user.activePackageIds : [];
    const isAddon = packageData.packageType === "addon" || packageId === "accountability-monthly";
    const update = {
      approvalStatus: "approved", selectedPackageId: packageId,
      activePackageId: isAddon ? (user.activePackageId || "free") : packageId,
      activePackageIds: FieldValue.arrayUnion(packageId), paymentStatus: "approved",
      updatedAt: FieldValue.serverTimestamp(), approvedBy: reviewerUid
    };
    if (isAddon) update.accountabilityExpiresAt = Timestamp.fromMillis(Date.now() + 30 * 24 * 60 * 60 * 1000);
    if (packageId === "infinity-pro-bundle") update.activePackageIds = FieldValue.arrayUnion("infinity-pro-bundle", "max-bundle", "infinity-bundle", "accountability-monthly");
    tx.update(userRef, update);
    tx.update(paymentRef, { status: "approved", reviewedBy: reviewerUid, reviewedAt: FieldValue.serverTimestamp(), verifiedBasePrice: basePrice, verifiedDiscount: basePrice - expectedAmount });
    if (promo && !redemptionSnap.exists) {
      tx.update(codeRef, { usesCount: FieldValue.increment(1), totalRevenue: FieldValue.increment(expectedAmount), totalDiscount: FieldValue.increment(basePrice - expectedAmount), updatedAt: FieldValue.serverTimestamp() });
      tx.create(redemptionRef, {
        paymentId, promoCodeId: currentPayment.promoCodeId, code: promo.code || currentPayment.promoCodeId,
        ambassadorUid: promo.ambassadorUid || currentPayment.ambassadorUid || "",
        ambassadorName: promo.ambassadorName || currentPayment.ambassadorName || "",
        studentUid: currentPayment.uid, studentName: currentPayment.fullName || "Student",
        email: currentPayment.email || "", phone: currentPayment.phone || "",
        packageId, packageTitle: packageData.title || configured.title,
        amount: expectedAmount, basePrice, discountAmount: basePrice - expectedAmount,
        transactionId: currentPayment.transactionId || "", createdAt: FieldValue.serverTimestamp()
      });
    }
    return { status: "approved", packageId, promoRecorded: !!promo };
  });
});
