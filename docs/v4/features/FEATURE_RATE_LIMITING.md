# Phase 14b — API Rate Limiting & Abuse Prevention

> **Status:** Completed [SUCCESS] · **Complexity:** Medium · **Phase:** 14 (Security Hardening)
> **Last Updated:** 2026-06-02

> [!NOTE]
> **Production Implementation Summary:**
> - **Serverless Rate Limiting**: Centralized using **Upstash Redis** sliding window algorithm via `@upstash/ratelimit`. This ensures edge-compatible execution without persistent TCP connections.
> - **Dual-Layer Defense-in-Depth**:
>   - **First Layer (Next.js Middleware)**: Global IP-based rate limiting of 200 requests per 60-second sliding window, and approximate route-based user limits using cookie session hashes to protect endpoints like `/api/vault/upload-request` and `/api/livekit/get-token` before costly session updates.
>   - **Second Layer (Route Handlers)**: Enforces precise, secure limiting inside API handlers using validated database `user.id` sessions.
> - **Seamless Client Integration**: The centralized API client `apiFetch` captures `429` responses globally, shows a dark-themed toast countdown, and implements automatic background retries after the specified `Retry-After` window.
> - **Fail-Safe Integrity**: The rate limiter runs in fail-open mode, ensuring the system remains completely operational for all users if Upstash Redis encounters network latency or service disruption.

---

## 1. Feature Overview

### What It Does

Rate limiting is the **first line of defense** against API abuse. It caps the number of requests a client (identified by IP or authenticated user) can make to any given endpoint within a sliding time window. When the limit is exceeded, the server responds with `429 Too Many Requests` and a `Retry-After` header indicating when the client may try again.

### Why It Matters

Without rate limiting, Connect's API surface is exposed to several attack vectors:

| Attack Vector | Unprotected Impact |
|---|---|
| **Presigned URL Spam** | A bad actor hammers `/api/vault/upload-request`, generating thousands of presigned URLs. Even if no files are uploaded, the Supabase/S3 signing overhead and potential for leaked URLs creates risk. |
| **Storage Cost Inflation** | Mass uploads via generated presigned URLs can run up S3/R2 egress and storage costs, especially on BYOS providers where the *user's own* bucket gets hit. |
| **Brute-Force Login** | Credential stuffing or dictionary attacks against the `/login` endpoint can compromise user accounts. |
| **LiveKit Token Exhaustion** | Generating excessive LiveKit room tokens degrades video infrastructure and may hit LiveKit's own API limits. |
| **General DoS** | Flooding any API route with thousands of requests per second degrades service for all legitimate users. |

> [!IMPORTANT]
> This feature is a **prerequisite** for any public/production deployment. It directly supports the goals outlined in [SECURITY_COMPLIANCE.md](file:///c:/Users/HP/Desktop/connect/docs/v4/SECURITY_COMPLIANCE.md) Section 1 and Phase 14 of the [V4_PROJECT_PLAN.md](file:///c:/Users/HP/Desktop/connect/docs/v4/V4_PROJECT_PLAN.md).

---

## 2. Complexity Assessment

| Dimension | Rating | Rationale |
|---|---|---|
| **Overall** | **Medium** | Upstash provides a turnkey SDK, but correct per-route policy design, middleware integration with the existing Supabase auth middleware, and graceful client-side UX require careful engineering. |
| Integration Effort | Low | `@upstash/ratelimit` and `@upstash/redis` are designed for Next.js Edge Runtime. Drop-in compatible. |
| Policy Design | Medium | Defining appropriate thresholds per endpoint requires balancing security against false-positive risk (e.g., corporate NAT). |
| Middleware Complexity | Medium | The existing [middleware.ts](file:///c:/Users/HP/Desktop/connect/src/middleware.ts) must be extended without breaking the Supabase session refresh logic in [supabase/middleware.ts](file:///c:/Users/HP/Desktop/connect/src/lib/supabase/middleware.ts). Rate limiting must execute **before** session validation to protect against unauthenticated floods. |
| Client-Side Handling | Low–Medium | Toast notifications, retry countdowns, and preventing UI state corruption when a 429 is received. |
| Observability | Low | Upstash provides a built-in dashboard; minimal custom logging needed. |

---

## 3. Tech Stack & Dependencies

### New Packages

```bash
npm install @upstash/redis @upstash/ratelimit
```

| Package | Version | Purpose | Edge Compatible |
|---|---|---|---|
| `@upstash/redis` | `^1.34.x` | Serverless Redis client over HTTP (REST). No persistent TCP connections. | Yes |
| `@upstash/ratelimit` | `^2.0.x` | Sliding-window, fixed-window, and token-bucket rate limiting algorithms backed by Upstash Redis. | Yes |

### External Services

| Service | Plan | Notes |
|---|---|---|
| **Upstash Redis** | Free tier → Pro | Free: 10,000 commands/day, 256 MB. Pro: pay-per-command ($0.2/100K commands). A single rate limit check = **2 Redis commands** (read + write). |

### Environment Variables

```env
# .env.local
UPSTASH_REDIS_REST_URL=https://<your-instance>.upstash.io
UPSTASH_REDIS_REST_TOKEN=AX...your-token
```

> [!CAUTION]
> Never commit these values to version control. The `.env.local` file is already gitignored in this project. For Vercel deployments, set these in **Settings → Environment Variables** with production/preview/development scopes.

### Existing Dependencies (Unchanged)

| Package | Role in Rate Limiting |
|---|---|
| `next` (16.2.4) | Middleware execution environment (Edge Runtime) |
| `@supabase/ssr` | Session extraction for user-based rate limiting (runs *after* rate limit check) |
| `react-hot-toast` | Client-side 429 notification toasts |

---

## 4. Architecture & Data Flow

### 4.1 High-Level Flow

```mermaid
flowchart TD
    A["Client Request"] --> B{"Next.js Middleware<br/>(Edge Runtime)"}
    
    B --> C{"Is static asset?<br/>(_next/static, images, etc.)"}
    C -- Yes --> D["Bypass — serve directly"]
    C -- No --> E{"Global Rate Limit<br/>(IP-based, 200/60s)"}
    
    E -- Exceeded --> F["Return 429<br/>+ Retry-After header"]
    E -- Allowed --> G{"Route-specific<br/>rate limit?"}
    
    G -- No --> H["Continue to<br/>Supabase session refresh"]
    G -- Yes --> I{"Match route policy"}
    
    I --> J["/api/vault/upload-request<br/>20 req / 10 min / user"]
    I --> K["/api/livekit/get-token<br/>10 req / 5 min / user"]
    I --> L["/login<br/>5 req / 15 min / IP"]
    
    J & K & L --> M{"Route limit<br/>exceeded?"}
    M -- Yes --> F
    M -- No --> H
    
    H --> N["updateSession()"]
    N --> O["Route Handler / Page"]
    
    O --> P["Response to Client"]
    
    style F fill:#ff4444,color:#fff
    style D fill:#22c55e,color:#fff
    style E fill:#3b82f6,color:#fff
    style J fill:#f59e0b,color:#000
    style K fill:#f59e0b,color:#000
    style L fill:#f59e0b,color:#000
```

### 4.2 Sliding Window Algorithm

The **sliding window** algorithm is the ideal choice for Connect. Unlike fixed-window counters (which allow burst traffic at window boundaries) or token buckets (which are more complex for simple request counting), sliding windows provide smooth, predictable rate limiting.

```mermaid
sequenceDiagram
    participant C as Client
    participant M as Middleware
    participant R as Upstash Redis

    C->>M: GET /api/vault/upload-request
    M->>R: EVALSHA slidingWindow<br/>key="ratelimit:user:abc123:vault-upload"<br/>window=600s, limit=20
    R-->>M: {success: true, remaining: 14, reset: 1716350400000}
    M->>M: Set X-RateLimit-* headers
    M-->>C: 200 OK (with rate limit headers)
    
    Note over C,R: ... 20 requests later ...
    
    C->>M: GET /api/vault/upload-request
    M->>R: EVALSHA slidingWindow
    R-->>M: {success: false, remaining: 0, reset: 1716350400000}
    M-->>C: 429 Too Many Requests<br/>Retry-After: 47
```

### 4.3 Middleware Execution Order

The rate limiting logic must integrate cleanly with the existing middleware stack:

```
┌─────────────────────────────────────────────┐
│              Next.js Middleware              │
├─────────────────────────────────────────────┤
│  1. Static Asset Bypass (matcher config)    │
│  2. ★ Global Rate Limit (IP-based)          │  ← NEW
│  3. ★ Route-Specific Rate Limit             │  ← NEW
│  4. Supabase Session Refresh (updateSession)│  ← EXISTING
│  5. Auth Redirects (/login guard)           │  ← EXISTING
└─────────────────────────────────────────────┘
```

> [!NOTE]
> Rate limiting runs **before** Supabase session refresh intentionally. This protects against unauthenticated DDoS floods that would otherwise trigger expensive `supabase.auth.getUser()` calls for every request.

---

## 5. Implementation

### 5.1 Rate Limiter Configuration Module

Create a dedicated configuration module to centralize all rate limit policies:

**`src/lib/rate-limit.ts`**

```typescript
import { Redis } from "@upstash/redis";
import { Ratelimit } from "@upstash/ratelimit";

// ─── Redis Client ──────────────────────────────────────────────
// Uses HTTP-based connection (no TCP), works on Edge Runtime.
const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

// ─── Global Limiter ────────────────────────────────────────────
// Applied to ALL non-static requests. Identified by IP.
// 200 requests per 60-second sliding window.
export const globalLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(200, "60 s"),
  prefix: "ratelimit:global",
  analytics: true,
});

// ─── Vault Upload Limiter ──────────────────────────────────────
// Presigned URL generation is expensive and a prime abuse target.
// 20 requests per 10 minutes, identified by authenticated user ID.
export const vaultUploadLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(20, "10 m"),
  prefix: "ratelimit:vault-upload",
  analytics: true,
});

// ─── LiveKit Token Limiter ─────────────────────────────────────
// Token generation for video calls.
// 10 requests per 5 minutes, identified by authenticated user ID.
export const livekitTokenLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, "5 m"),
  prefix: "ratelimit:livekit-token",
  analytics: true,
});

// ─── Login Limiter ─────────────────────────────────────────────
// Brute-force prevention. Strict limits.
// 5 attempts per 15 minutes, identified by IP address.
export const loginLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, "15 m"),
  prefix: "ratelimit:login",
  analytics: true,
});

// ─── Route → Limiter Mapping ───────────────────────────────────
// Maps URL path prefixes to their corresponding rate limiters
// and the identifier strategy (IP vs. User).
export type IdentifierStrategy = "ip" | "user";

export interface RouteRateLimitConfig {
  limiter: Ratelimit;
  identifierStrategy: IdentifierStrategy;
}

export const ROUTE_RATE_LIMITS: Record<string, RouteRateLimitConfig> = {
  "/api/vault/upload-request": {
    limiter: vaultUploadLimiter,
    identifierStrategy: "user",
  },
  "/api/livekit/get-token": {
    limiter: livekitTokenLimiter,
    identifierStrategy: "user",
  },
  "/login": {
    limiter: loginLimiter,
    identifierStrategy: "ip",
  },
};
```

### 5.2 Updated Middleware

The existing [middleware.ts](file:///c:/Users/HP/Desktop/connect/src/middleware.ts) must be refactored to insert rate limiting before the Supabase session refresh. The key design decision is to keep the middleware **lean** — the heavy lifting is delegated to the rate limit module.

**`src/middleware.ts`** (full replacement)

```typescript
import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import {
  globalLimiter,
  ROUTE_RATE_LIMITS,
  type RouteRateLimitConfig,
} from "@/lib/rate-limit";

// ─── Helpers ───────────────────────────────────────────────────

/**
 * Extract the client IP from the request.
 * Vercel sets x-forwarded-for; fallback to x-real-ip or "anonymous".
 */
function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    // x-forwarded-for can be a comma-separated list; take the first (original client)
    return forwarded.split(",")[0].trim();
  }
  return request.headers.get("x-real-ip") ?? "127.0.0.1";
}

/**
 * Build a 429 response with proper rate limit headers.
 */
function rateLimitResponse(
  resetTimestamp: number,
  limit: number,
  endpoint: string
): NextResponse {
  const now = Date.now();
  const retryAfterSeconds = Math.max(
    0,
    Math.ceil((resetTimestamp - now) / 1000)
  );

  return new NextResponse(
    JSON.stringify({
      error: "Too Many Requests",
      message: `Rate limit exceeded for ${endpoint}. Please retry after ${retryAfterSeconds} seconds.`,
      retryAfter: retryAfterSeconds,
    }),
    {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        "Retry-After": String(retryAfterSeconds),
        "X-RateLimit-Limit": String(limit),
        "X-RateLimit-Remaining": "0",
        "X-RateLimit-Reset": String(resetTimestamp),
      },
    }
  );
}

/**
 * Attach rate limit informational headers to a passing response.
 */
function attachRateLimitHeaders(
  response: NextResponse,
  remaining: number,
  limit: number,
  reset: number
): NextResponse {
  response.headers.set("X-RateLimit-Limit", String(limit));
  response.headers.set("X-RateLimit-Remaining", String(remaining));
  response.headers.set("X-RateLimit-Reset", String(reset));
  return response;
}

/**
 * Find the matching route-specific rate limit config for a given pathname.
 */
function findRouteConfig(
  pathname: string
): [string, RouteRateLimitConfig] | null {
  for (const [route, config] of Object.entries(ROUTE_RATE_LIMITS)) {
    if (pathname.startsWith(route)) {
      return [route, config];
    }
  }
  return null;
}

// ─── Main Middleware ────────────────────────────────────────────

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const clientIp = getClientIp(request);

  // ── Step 1: Skip rate limiting for CORS preflight requests ──
  // OPTIONS requests should never be rate-limited; they are
  // browser-initiated and blocking them breaks CORS entirely.
  if (request.method === "OPTIONS") {
    return await updateSession(request);
  }

  // ── Step 2: Global Rate Limit (IP-based) ────────────────────
  const globalResult = await globalLimiter.limit(clientIp);

  if (!globalResult.success) {
    return rateLimitResponse(globalResult.reset, globalResult.limit, "global");
  }

  // ── Step 3: Route-Specific Rate Limit ───────────────────────
  const routeMatch = findRouteConfig(pathname);

  if (routeMatch) {
    const [routeName, routeConfig] = routeMatch;

    // Determine the identifier based on strategy
    let identifier: string;

    if (routeConfig.identifierStrategy === "user") {
      // For user-based limiting, we need the user ID from the session.
      // However, calling supabase.auth.getUser() here is expensive.
      // Compromise: use the Supabase auth cookie's session token as
      // a proxy identifier. If no session cookie exists, fall back to IP.
      const authCookie = request.cookies.getAll().find(
        (c) => c.name.startsWith("sb-") && c.name.endsWith("-auth-token")
      );

      if (authCookie) {
        // Use a hash-like substring of the cookie value for privacy
        // The cookie value itself is unique per session
        identifier = `user:${authCookie.value.substring(0, 64)}`;
      } else {
        // No session — fall back to IP (unauthenticated request to
        // a protected route; Supabase middleware will redirect anyway)
        identifier = `ip:${clientIp}`;
      }
    } else {
      identifier = `ip:${clientIp}`;
    }

    const routeResult = await routeConfig.limiter.limit(identifier);

    if (!routeResult.success) {
      return rateLimitResponse(
        routeResult.reset,
        routeResult.limit,
        routeName
      );
    }
  }

  // ── Step 4: Continue to Supabase session refresh + auth ─────
  const response = await updateSession(request);

  // Attach global rate limit headers to the final response
  // so clients can monitor their remaining quota.
  attachRateLimitHeaders(
    response,
    globalResult.remaining,
    globalResult.limit,
    globalResult.reset
  );

  return response;
}

// ─── Matcher Configuration ─────────────────────────────────────
// Unchanged from existing config. Static assets are excluded.
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest|manifest\\.json|service-worker\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
```

### 5.3 Client-Side 429 Handling

A shared fetch wrapper should gracefully handle `429` responses across all client components:

**`src/lib/api-client.ts`**

```typescript
import toast from "react-hot-toast";

interface RateLimitError {
  error: string;
  message: string;
  retryAfter: number;
}

/**
 * A fetch wrapper that handles rate-limiting (429) responses globally.
 * Displays a toast notification with a countdown and optionally retries.
 */
export async function apiFetch(
  url: string,
  options?: RequestInit
): Promise<Response> {
  const response = await fetch(url, options);

  if (response.status === 429) {
    const body: RateLimitError = await response.json();
    const retryAfter = body.retryAfter || 60;

    toast.error(
      `Slow down! Too many requests. Try again in ${retryAfter}s.`,
      {
        duration: Math.min(retryAfter * 1000, 10000),
        id: "rate-limit-toast", // Prevent duplicate toasts
        icon: "🚫",
        style: {
          background: "#161b22",
          color: "#f0f6fc",
          border: "1px solid #f85149",
        },
      }
    );

    // Throw a specific error so callers can handle retry logic
    const error = new Error(`Rate limited. Retry after ${retryAfter}s.`);
    (error as any).retryAfter = retryAfter;
    (error as any).isRateLimited = true;
    throw error;
  }

  return response;
}

/**
 * Fetch with automatic retry on 429.
 * Will wait for the Retry-After duration and retry once.
 */
export async function apiFetchWithRetry(
  url: string,
  options?: RequestInit,
  maxRetries: number = 1
): Promise<Response> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await apiFetch(url, options);
    } catch (error: any) {
      if (error.isRateLimited && attempt < maxRetries) {
        const waitMs = (error.retryAfter || 60) * 1000;
        toast.loading(`Retrying in ${error.retryAfter}s...`, {
          id: "rate-limit-retry",
          duration: waitMs,
          style: {
            background: "#161b22",
            color: "#f0f6fc",
          },
        });
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        toast.dismiss("rate-limit-retry");
        continue;
      }
      throw error;
    }
  }
  // Unreachable, but satisfies TypeScript
  throw new Error("Max retries exceeded");
}
```

### 5.4 Per-Route Limiter in API Route Handlers (Alternative Pattern)

For routes that require more granular control (e.g., checking the user ID from the database session rather than the cookie), rate limiting can also be applied **inside** the route handler itself as a secondary defense layer:

**`src/app/api/vault/upload-request/route.ts`** (example)

```typescript
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { vaultUploadLimiter } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  const supabase = await createClient();

  // Authenticate
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // ── Secondary Rate Limit (user-ID granularity) ──────────────
  const { success, remaining, reset } = await vaultUploadLimiter.limit(
    user.id
  );

  if (!success) {
    const retryAfter = Math.ceil((reset - Date.now()) / 1000);
    return NextResponse.json(
      {
        error: "Too Many Requests",
        message: `Upload request limit exceeded. Try again in ${retryAfter}s.`,
        retryAfter,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfter),
          "X-RateLimit-Limit": String(20),
          "X-RateLimit-Remaining": String(remaining),
          "X-RateLimit-Reset": String(reset),
        },
      }
    );
  }

  // ... proceed with presigned URL generation ...
}
```

> [!TIP]
> The middleware provides the **first layer** of defense using session cookie fingerprints. The route handler provides a **second layer** using the actual authenticated `user.id`. This defense-in-depth approach ensures that even if the middleware identifier is spoofed, the route-level check still protects the endpoint.

---

## 6. Implementation Checkpoints

### Checkpoint 1: Upstash Redis Provisioning

| Item | Acceptance Criteria |
|---|---|
| Create Upstash Redis database | Database created at [console.upstash.com](https://console.upstash.com), REST endpoint active |
| Set environment variables | `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` added to `.env.local` |
| Verify connectivity | A simple script (`npx tsx scripts/test-redis.ts`) can `SET` and `GET` a key |
| Add to Vercel env vars | Both variables set for production, preview, and development environments |

### Checkpoint 2: Rate Limit Module

| Item | Acceptance Criteria |
|---|---|
| Create `src/lib/rate-limit.ts` | File exports `globalLimiter`, `vaultUploadLimiter`, `livekitTokenLimiter`, `loginLimiter`, and `ROUTE_RATE_LIMITS` |
| All limiters use sliding window | `Ratelimit.slidingWindow()` used for every limiter instance |
| Analytics enabled | `analytics: true` set on all limiters for Upstash dashboard visibility |
| TypeScript types exported | `IdentifierStrategy` and `RouteRateLimitConfig` exported |

### Checkpoint 3: Middleware Integration

| Item | Acceptance Criteria |
|---|---|
| Refactor `src/middleware.ts` | Rate limiting logic runs **before** `updateSession()` |
| Global limiter active | All non-static, non-OPTIONS requests are checked against the global 200/60s policy |
| Route-specific limiters active | Requests to `/api/vault/upload-request`, `/api/livekit/get-token`, and `/login` are checked against their respective policies |
| CORS preflight bypass | `OPTIONS` requests skip all rate limiting |
| 429 response format | Returns JSON body with `error`, `message`, and `retryAfter` fields |
| Response headers | `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` set on **every** response (informational on pass, authoritative on block) |
| Existing auth flow unbroken | Unauthenticated users are still redirected to `/login`; authenticated users on `/login` still redirected to `/` |

### Checkpoint 4: Client-Side Handling

| Item | Acceptance Criteria |
|---|---|
| Create `src/lib/api-client.ts` | `apiFetch` and `apiFetchWithRetry` exported |
| Toast notification on 429 | Dark-themed toast appears with retry countdown using `react-hot-toast` |
| Duplicate toast prevention | Toast uses `id: "rate-limit-toast"` to prevent stacking |
| Retry logic | `apiFetchWithRetry` waits for `Retry-After` seconds and retries once by default |

### Checkpoint 5: Route Handler Hardening

| Item | Acceptance Criteria |
|---|---|
| `/api/vault/upload-request` | Secondary rate limit using actual `user.id` (not cookie proxy) |
| `/api/livekit/get-token` | Secondary rate limit using actual `user.id` |
| Headers consistent | Route-level 429 responses include the same header format as middleware-level |

### Checkpoint 6: Testing & Observability

| Item | Acceptance Criteria |
|---|---|
| Load test with 250 rapid requests | Global limiter returns 429 after request 200 |
| Login brute-force test | 6th login attempt within 15 minutes returns 429 |
| Upstash analytics dashboard | All rate limit events visible in the Upstash console under the `ratelimit:*` prefix |
| `npm run build` passes | No TypeScript or ESLint errors; middleware compiles to Edge Runtime successfully |

---

## 7. Possible Problems & Solutions

| # | Problem | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| 1 | **False positives behind corporate NAT/VPN** — Multiple legitimate users share one public IP. The global IP-based limiter (200/60s) may throttle an entire office. | **High** | **Medium** | Set the global IP limit generously (200/60s is already high). For route-specific limits, prefer **user-based** identification over IP. Consider adding a configurable allowlist of known corporate IP ranges via env var: `RATE_LIMIT_IP_ALLOWLIST`. |
| 2 | **Upstash free tier exhaustion** — Free tier allows 10,000 commands/day. Each rate limit check costs ~2 commands (read + write via the Lua script). At 200 requests/minute peak, the free tier is exhausted in ~25 minutes. | **High** | **High** | Upgrade to Upstash **Pay-as-you-go** ($0.2/100K commands) before production. For development, use the free tier but add a fallback: if the Redis call throws, **allow** the request (fail-open) rather than blocking all traffic. |
| 3 | **Middleware cold starts on Vercel Edge** — Edge functions may have ~50ms cold starts. Adding Redis HTTP calls adds ~30-80ms RTT per request. | **Medium** | **Low** | Upstash Redis REST is optimized for edge latency (~10-30ms globally). The `@upstash/redis` SDK uses HTTP pipelining. Total added latency is acceptable (<100ms). Monitor via Vercel's function duration metrics. |
| 4 | **CORS preflight (OPTIONS) being rate-limited** — Browsers send an OPTIONS request before cross-origin POST/PUT/DELETE. If rate-limited, the actual request never fires, causing silent failures. | **High** | **High** | Explicitly skip all rate limiting for `OPTIONS` requests (implemented in the middleware code above). The matcher config should also be reviewed to ensure preflight paths are handled. |
| 5 | **Rate limit headers not set on redirects** — The existing middleware returns `NextResponse.redirect()` for auth redirects. These redirect responses won't carry `X-RateLimit-*` headers. | **Medium** | **Low** | This is acceptable. Rate limit headers are informational for the client. Redirect responses (302) are immediately followed by a new request, which will get its own headers. |
| 6 | **Cookie-based user identification is fragile** — The middleware uses the Supabase auth cookie value as a proxy for user ID. If the cookie rotates (session refresh), the user gets a "fresh" rate limit window. | **Medium** | **Medium** | The middleware cookie check is a **first-layer approximation**. The route handler applies a **second-layer** check using the actual `user.id` from the database session (see Section 5.4). This defense-in-depth ensures accurate per-user limiting where it matters most. |
| 7 | **WebSocket/Realtime connections** — Supabase Realtime uses WebSocket connections, which are long-lived and not subject to HTTP request-based rate limiting. | **Low** | **Low** | Supabase handles Realtime rate limiting server-side via their own infrastructure. Our middleware only intercepts HTTP requests. Document this boundary clearly for the team. |
| 8 | **Race conditions during sliding window transitions** — Two near-simultaneous requests could both pass the limit check if Redis commands interleave. | **Very Low** | **Low** | `@upstash/ratelimit` uses atomic Lua scripts executed on the Redis server. This guarantees atomicity—no race conditions possible. |
| 9 | **Client-side clock skew** — The `Retry-After` header value is computed server-side. If the client's clock is significantly off, the retry countdown may be inaccurate. | **Low** | **Low** | Use the `retryAfter` field from the JSON response body (relative seconds) rather than the absolute `X-RateLimit-Reset` timestamp. The client-side code already does this. |
| 10 | **Build failure: Edge Runtime compatibility** — Some Node.js APIs (e.g., `fs`, `crypto` module) are unavailable in Edge Runtime, which the middleware runs on. | **Low** | **High** | Both `@upstash/redis` and `@upstash/ratelimit` are explicitly designed for Edge Runtime. They use only `fetch()` internally. No Node.js-specific APIs. Verified by Upstash. |

---

## 8. Security Considerations

### 8.1 IP Spoofing via Headers

> [!WARNING]
> The `x-forwarded-for` header can be spoofed by malicious clients if there is no trusted reverse proxy in front of the application. On **Vercel**, the platform strips and re-sets `x-forwarded-for` to the actual client IP, so this is safe in production. In **local development**, the header may be unreliable.

**Mitigation:** On Vercel, always trust the first entry of `x-forwarded-for`. If self-hosting behind a reverse proxy (e.g., Nginx, Cloudflare), configure the proxy to set `x-real-ip` and strip client-supplied `x-forwarded-for`.

### 8.2 Fail-Open vs. Fail-Closed

The rate limiter must decide what to do when Upstash Redis is **unreachable** (network failure, service outage):

| Strategy | Behavior | Risk |
|---|---|---|
| **Fail-Open** (recommended) | Allow the request through | Temporary loss of rate limiting during outage; availability preserved |
| **Fail-Closed** | Block the request with 500 | All traffic blocked during outage; total service disruption |

**Implementation:**

```typescript
try {
  const result = await globalLimiter.limit(clientIp);
  if (!result.success) return rateLimitResponse(/* ... */);
} catch (error) {
  // Fail-open: Redis is unreachable, allow the request
  console.error("[RateLimit] Redis unreachable, failing open:", error);
  // Optionally: report to error tracking (e.g., Sentry)
}
```

### 8.3 Enumeration Prevention

Rate limit responses should **not** reveal whether a user account exists. The `/login` endpoint's 429 response must use the same generic message regardless of whether the username/email was valid:

```json
{
  "error": "Too Many Requests",
  "message": "Rate limit exceeded. Please retry after 847 seconds.",
  "retryAfter": 847
}
```

### 8.4 Rate Limit Bypass Prevention

- **Do not** expose rate limit configuration values in client-side code.
- **Do not** allow clients to reset their own rate limit windows (no "reset" API).
- **Do not** use client-supplied identifiers (e.g., a custom header claiming user identity) for rate limit keying. Always derive the identifier server-side from the IP or authenticated session.

### 8.5 Distributed Rate Limiting

Because Upstash Redis is a **single centralized** store, rate limits are enforced consistently across all Vercel Edge nodes globally. There is no risk of a user circumventing limits by hitting different geographic edge nodes—all nodes query the same Redis instance.

---

## 9. Testing Strategy

### 9.1 Unit Tests

Test the rate limit module in isolation:

```typescript
// __tests__/lib/rate-limit.test.ts
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

describe("Rate Limit Configuration", () => {
  it("should create a global limiter with 200/60s sliding window", () => {
    // Verify limiter is instantiated (mock Redis)
    expect(globalLimiter).toBeInstanceOf(Ratelimit);
  });

  it("should map /api/vault/upload-request to vaultUploadLimiter", () => {
    const config = ROUTE_RATE_LIMITS["/api/vault/upload-request"];
    expect(config).toBeDefined();
    expect(config.identifierStrategy).toBe("user");
  });

  it("should map /login to loginLimiter with IP strategy", () => {
    const config = ROUTE_RATE_LIMITS["/login"];
    expect(config).toBeDefined();
    expect(config.identifierStrategy).toBe("ip");
  });
});
```

### 9.2 Integration Tests

Use Upstash's `@upstash/ratelimit` test helpers or a dedicated test Redis instance:

```typescript
// __tests__/integration/rate-limit.test.ts
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

describe("Sliding Window Rate Limiting", () => {
  const redis = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL!,
    token: process.env.UPSTASH_REDIS_REST_TOKEN!,
  });

  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(5, "10 s"),
    prefix: "test:ratelimit",
  });

  afterAll(async () => {
    // Clean up test keys
    const keys = await redis.keys("test:ratelimit:*");
    if (keys.length) await redis.del(...keys);
  });

  it("should allow 5 requests and block the 6th", async () => {
    const testId = `test-user-${Date.now()}`;

    for (let i = 0; i < 5; i++) {
      const result = await limiter.limit(testId);
      expect(result.success).toBe(true);
      expect(result.remaining).toBe(4 - i);
    }

    const blocked = await limiter.limit(testId);
    expect(blocked.success).toBe(false);
    expect(blocked.remaining).toBe(0);
  });

  it("should include a valid reset timestamp", async () => {
    const testId = `test-reset-${Date.now()}`;
    const result = await limiter.limit(testId);
    expect(result.reset).toBeGreaterThan(Date.now());
  });
});
```

### 9.3 Manual / Load Testing

Use a script or tool to rapidly fire requests and observe behavior:

**`scripts/test-rate-limit.ts`**

```typescript
/**
 * Run: npx tsx scripts/test-rate-limit.ts
 *
 * Sends 210 rapid requests to the local dev server and reports
 * which request first receives a 429 response.
 */
async function main() {
  const BASE_URL = "http://localhost:3000";
  const TOTAL_REQUESTS = 210;

  console.log(`Sending ${TOTAL_REQUESTS} requests to ${BASE_URL}...\n`);

  for (let i = 1; i <= TOTAL_REQUESTS; i++) {
    const res = await fetch(BASE_URL, { method: "GET" });
    const remaining = res.headers.get("X-RateLimit-Remaining");

    if (res.status === 429) {
      const body = await res.json();
      console.log(`❌ Request #${i}: 429 — Retry after ${body.retryAfter}s`);
      console.log(`   Rate limited after ${i - 1} successful requests.`);
      return;
    }

    if (i % 50 === 0 || i === 1) {
      console.log(`✅ Request #${i}: ${res.status} (remaining: ${remaining})`);
    }
  }

  console.log("⚠️  All requests passed — rate limiting may not be active.");
}

main().catch(console.error);
```

### 9.4 Verification Checklist

| Test Case | Method | Expected Result |
|---|---|---|
| 201st global request within 60s | Load script | `429` with `Retry-After` header |
| 21st upload-request within 10min | Manual via DevTools | `429` with vault-specific message |
| 6th login attempt within 15min | Manual form submission | `429` with brute-force message |
| OPTIONS preflight request | `curl -X OPTIONS` | `200` (never rate-limited) |
| Upstash Redis down | Kill Redis / invalid token | Request passes through (fail-open), error logged |
| `npm run build` | CI/CD | Clean build, no Edge Runtime errors |
| Rate limit headers on all responses | DevTools Network tab | `X-RateLimit-*` headers present |
| Toast notification on 429 | Trigger from UI | Dark-themed toast with countdown appears, no duplicates |

---

## 10. Environment Configuration Summary

### Development

```env
# .env.local
UPSTASH_REDIS_REST_URL=https://adapted-garfish-12345.upstash.io
UPSTASH_REDIS_REST_TOKEN=AXxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

### Production (Vercel)

Set via Vercel Dashboard → Settings → Environment Variables:

| Variable | Scope | Notes |
|---|---|---|
| `UPSTASH_REDIS_REST_URL` | Production, Preview | Upstash console → Database → REST API → Endpoint |
| `UPSTASH_REDIS_REST_TOKEN` | Production, Preview | Upstash console → Database → REST API → Token |

> [!TIP]
> Upstash offers a **Vercel Integration** that automatically provisions a Redis database and injects the environment variables. Install it from the [Vercel Marketplace](https://vercel.com/integrations/upstash) for zero-config setup.

---

## 11. File Change Summary

| File | Action | Purpose |
|---|---|---|
| `package.json` | Modified | Add `@upstash/redis` and `@upstash/ratelimit` dependencies |
| `.env.local` | Modified | Add `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` |
| `src/lib/rate-limit.ts` | **Created** | Centralized rate limiter configuration and route-policy mapping |
| `src/middleware.ts` | **Modified** | Insert global + route-specific rate limiting before Supabase session refresh |
| `src/lib/api-client.ts` | **Created** | Client-side fetch wrapper with 429 handling and retry logic |
| `src/app/api/vault/upload-request/route.ts` | **Modified** | Secondary user-ID-based rate limit inside route handler |
| `src/app/api/livekit/get-token/route.ts` | **Modified** | Secondary user-ID-based rate limit inside route handler |
| `scripts/test-rate-limit.ts` | **Created** | Load testing script for manual verification |

---

## 12. Rate Limit Policy Quick Reference

| Endpoint | Limit | Window | Identifier | Algorithm | Rationale |
|---|---|---|---|---|---|
| `*` (global) | 200 | 60 seconds | Client IP | Sliding window | General DoS protection for all routes |
| `/api/vault/upload-request` | 20 | 10 minutes | User ID | Sliding window | Prevent presigned URL generation abuse; protect S3/R2 costs |
| `/api/livekit/get-token` | 10 | 5 minutes | User ID | Sliding window | Prevent video token exhaustion; respect LiveKit API limits |
| `/login` | 5 | 15 minutes | Client IP | Sliding window | Brute-force credential stuffing prevention |

> [!NOTE]
> All limits are **per-identifier**, not global totals. Two different users or IPs each get their own independent rate limit window.

---

*This document is part of the Connect V4 Security Hardening initiative (Phase 14). For the broader security roadmap, see [SECURITY_COMPLIANCE.md](file:///c:/Users/HP/Desktop/connect/docs/v4/SECURITY_COMPLIANCE.md).*
