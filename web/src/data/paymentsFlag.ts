// VITE_PAYMENTS_ENABLED, apart from ./payments (the billing API) so the main screen can read it on its own.

/** The 요금제 screens and billing calls exist only when VITE_PAYMENTS_ENABLED=1. */
export function paymentsEnabled(): boolean {
  return import.meta.env.VITE_PAYMENTS_ENABLED === '1'
}
