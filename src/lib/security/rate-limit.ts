import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

// Configure Upstash Redis client
const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

let ratelimit: Ratelimit | null = null;

if (redisUrl && redisToken) {
  try {
    const redis = new Redis({
      url: redisUrl,
      token: redisToken,
    });

    // Create a sliding window rate limiter: 100 requests per 10 minutes (600 seconds)
    ratelimit = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(100, '10 m'),
      analytics: true,
      prefix: '@connect/ratelimit',
    });
  } catch (error) {
    console.error('Failed to initialize Upstash Redis Rate Limiter:', error);
  }
} else {
  console.warn(
    '⚠️ Upstash Redis environment variables are missing (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN). ' +
      'Rate-limiting will run in BYPASS/DEV mode (allowing all requests).'
  );
}

interface RateLimitResponse {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
}

/**
 * Checks the rate limit for a specific key (e.g. IP address or user ID).
 * If Upstash Redis is not configured, it fails open (returns success: true) to prevent system downtime.
 */
export async function checkRateLimit(key: string): Promise<RateLimitResponse> {
  if (!ratelimit) {
    return {
      success: true,
      limit: 100,
      remaining: 99,
      reset: Date.now() + 600000,
    };
  }

  try {
    const result = await ratelimit.limit(key);
    return {
      success: result.success,
      limit: result.limit,
      remaining: result.remaining,
      reset: result.reset,
    };
  } catch (error) {
    console.error('Rate limiting error, failing open:', error);
    return {
      success: true,
      limit: 100,
      remaining: 99,
      reset: Date.now() + 600000,
    };
  }
}
