/**
 * SureStep — src/services/expoPushService.ts
 *
 * Deprecated legacy Expo Push registration module.
 * Authoritative remote push registration is consolidated into Firebase Cloud Messaging
 * (`fcmTokenService.ts`). Retained only as a guarded no-op compatibility shim.
 */

export async function bootstrapExpoPushToken(): Promise<string | null> {
  console.warn('[Push] Legacy Expo push token registration has been retired in favor of direct FCM.');
  return null;
}
