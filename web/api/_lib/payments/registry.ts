// The providers the deployed endpoints can use. Only the real ones (stubs for now); the mock provider
// (./mock.ts) is never created here, so it cannot be reached from /api/billing or /api/billing-webhook.

import { createAppStoreProvider } from './appstore.js'
import { createTossProvider } from './toss.js'
import type { PaymentProvider, ProviderId } from './types.js'

/** Providers a client or a webhook URL may name. 'mock' is not one of them. */
export const PUBLIC_PROVIDER_IDS = ['toss', 'appstore'] as const
export type PublicProviderId = (typeof PUBLIC_PROVIDER_IDS)[number]

export const isPublicProviderId = (value: unknown): value is PublicProviderId =>
  typeof value === 'string' && (PUBLIC_PROVIDER_IDS as readonly string[]).includes(value)

export type ProviderLookup = (id: ProviderId) => PaymentProvider | null

/** Lazily creates each provider once; 'mock' (or anything else) → null. */
export function createProviderRegistry(): ProviderLookup {
  const cache = new Map<PublicProviderId, PaymentProvider>()
  return (id) => {
    if (!isPublicProviderId(id)) return null
    let provider = cache.get(id)
    if (!provider) {
      provider = id === 'toss' ? createTossProvider() : createAppStoreProvider()
      cache.set(id, provider)
    }
    return provider
  }
}
