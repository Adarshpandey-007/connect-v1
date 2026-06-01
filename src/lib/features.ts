/**
 * Feature flags for gradual rollout of V4 features.
 * In production, these should be backed by a remote config service
 * (e.g., LaunchDarkly, Supabase Edge Config, or a simple DB flag).
 */
export const FeatureFlags = {
  /** Use LiveKit SFU instead of P2P Mesh for video calls */
  USE_SFU_VIDEO: process.env.NEXT_PUBLIC_USE_SFU_VIDEO === 'true',
} as const
