// App Store (iOS, StoreKit 2 auto-renewable subscriptions) — STUB. Every method throws
// PaymentError('not_implemented'), which /api/billing(-webhook) answers with 501.
// Nothing here calls Apple, reads a key or trusts a client-sent receipt.
// App Review 3.1.1: the iOS app must not link to web payments; iOS buys only through StoreKit.
//
// Env the real implementation will read (names only; see web/.env.example):
//   APPSTORE_ISSUER_ID        App Store Connect API issuer id
//   APPSTORE_KEY_ID           In-App Purchase key id
//   APPSTORE_PRIVATE_KEY      contents of SubscriptionKey_XXXX.p8 (ES256), server only
//   APPSTORE_BUNDLE_ID        the iOS bundle id; every signed payload's bundleId must equal it
//   APPSTORE_PRODUCT_MONTHLY  product id of the monthly plan (period monthly)
//   APPSTORE_PRODUCT_YEARLY   product id of the yearly plan (period yearly)
//
// TODO(payments, before PAYMENTS_ENABLED is turned on for iOS):
// createCheckout
//   - Not used for iOS (StoreKit shows its own sheet). Return { provider: 'appstore', params: { productId,
//     appAccountToken } } where appAccountToken is a UUID we keep per household
//     (subscription_provider_refs), passed to Product.purchase(options: [.appAccountToken(...)]) so every
//     later notification can be mapped back to the household.
// verifyReceipt (receipt = Transaction.jwsRepresentation from StoreKit 2)
//   - JWS chain verification (never just base64-decode the payload):
//       1. Split header.payload.signature; header.alg must be ES256 and header.x5c must hold 3 certs.
//       2. x5c[2] must equal (byte for byte / fingerprint) Apple Root CA - G3, pinned in the code.
//       3. x5c[1] (Apple Worldwide Developer Relations intermediate) must be signed by the root,
//          x5c[0] (leaf) by the intermediate; check validity dates at signedDate and the Apple OIDs
//          (leaf 1.2.840.113635.100.6.11.1, intermediate 1.2.840.113635.100.6.2.1). Optionally OCSP.
//       4. Verify the ES256 signature of "header.payload" with the leaf public key (node:crypto
//          X509Certificate + verify with dsaEncoding 'ieee-p1363').
//     Apple's app-store-server-library (SignedDataVerifier) does all of this; prefer it over hand code.
//   - Then check bundleId === APPSTORE_BUNDLE_ID, environment (Production / Sandbox as configured),
//     productId ∈ {APPSTORE_PRODUCT_MONTHLY, APPSTORE_PRODUCT_YEARLY}, appAccountToken matches this
//     household, revocationDate absent, expiresDate in the future.
//   - App Store Server API transaction lookup (do not trust the client copy alone):
//     GET https://api.storekit.itunes.apple.com/inApps/v1/transactions/{transactionId}
//     (sandbox: api.storekit-sandbox.itunes.apple.com) with a JWT signed by APPSTORE_PRIVATE_KEY
//     (ES256, kid = APPSTORE_KEY_ID, iss = APPSTORE_ISSUER_ID, aud = "appstoreconnect-v1", bid = bundle id,
//     exp ≤ 60 min). The response's signedTransactionInfo is a JWS: verify it as above.
//     For status use GET /inApps/v1/subscriptions/{originalTransactionId}.
//   - Store originalTransactionId in subscription_provider_refs.original_transaction_id.
//   - eventId: "appstore:tx:<transactionId>". Invalid proof → PaymentError('invalid_receipt').
// handleWebhook (App Store Server Notifications V2, body { signedPayload })
// TODO(ordering): use signedDate / re-query the App Store Server API for the latest transaction instead of
//   applying the payload as-is, so a retried old notification can't roll back a newer renewal.
//   - Verify signedPayload with the same JWS chain verification, then verify the nested
//     data.signedTransactionInfo and data.signedRenewalInfo JWS the same way.
//   - Check data.bundleId and data.environment; unverifiable → PaymentError('invalid_signature') (→ 400).
//   - eventId = notificationUUID (Apple retries with the same UUID → payment_events dedupes it).
//   - Map notificationType / subtype: SUBSCRIBED, DID_RENEW → active; DID_FAIL_TO_RENEW with
//     GRACE_PERIOD → grace, otherwise past_due; EXPIRED, GRACE_PERIOD_EXPIRED → expired;
//     DID_CHANGE_RENEWAL_STATUS AUTO_RENEW_DISABLED → cancelAtPeriodEnd true (ENABLED → false);
//     REFUND, REVOKE → expired now; TEST → no change. Household from appAccountToken /
//     original_transaction_id. Unknown types → change null (recorded as ignored).
// cancel
//   - The server cannot cancel an App Store subscription: the user cancels in iOS Settings → Subscriptions
//     (show StoreKit's manageSubscriptionsSheet). Keep this as not_implemented or return a clear error.

import { PaymentError, type PaymentProvider } from './types.js'

const notImplemented = (what: string) => Promise.reject(new PaymentError('not_implemented', `appstore ${what} is not implemented`))

export function createAppStoreProvider(): PaymentProvider {
  return {
    id: 'appstore',
    createCheckout: () => notImplemented('createCheckout'),
    verifyReceipt: () => notImplemented('verifyReceipt'),
    handleWebhook: () => notImplemented('handleWebhook'),
    cancel: () => notImplemented('cancel'),
  }
}
