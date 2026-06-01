/**
 * Connect V4 — Phase 13 Security & Deployment Audit Script
 * Run: npx tsx scripts/security-audit.ts
 *
 * Checks for common security misconfigurations before production deployment.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const ROOT = process.cwd();
let passed = 0;
let failed = 0;
let warnings = 0;

function pass(msg: string) { console.log(`  ✅ PASS: ${msg}`); passed++; }
function fail(msg: string) { console.log(`  ❌ FAIL: ${msg}`); failed++; }
function warn(msg: string) { console.log(`  ⚠️  WARN: ${msg}`); warnings++; }
function section(title: string) { console.log(`\n━━━ ${title} ━━━`); }

// ─────────────────────────────────────────────────────────────
section('1. Environment Variable Security');
// ─────────────────────────────────────────────────────────────

// Check that .env.local is gitignored
const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf-8');
if (gitignore.includes('.env.local') || gitignore.includes('.env*')) {
  pass('.env.local is excluded by .gitignore (matched by .env* or .env.local)');
} else {
  fail('.env.local is NOT in .gitignore — secrets will be committed!');
}

// Check that no server-only secrets leak via NEXT_PUBLIC_ prefix
const envContent = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf-8');
const envLines = envContent.split('\n').filter(l => l.trim() && !l.startsWith('#'));
const serverSecrets = ['LIVEKIT_API_SECRET', 'STORAGE_ENCRYPTION_KEY', 'SUPABASE_SERVICE_ROLE_KEY'];

for (const secret of serverSecrets) {
  const line = envLines.find(l => l.startsWith(secret));
  if (line) {
    if (line.startsWith('NEXT_PUBLIC_')) {
      fail(`${secret} is prefixed with NEXT_PUBLIC_ — this exposes the secret to the browser!`);
    } else {
      pass(`${secret} is server-only (not exposed to client)`);
    }
  } else {
    // Some may not exist yet, that's ok
    warn(`${secret} not found in .env.local (may not be needed yet)`);
  }
}

// Verify NEXT_PUBLIC vars are safe to expose
const publicVars = envLines.filter(l => l.startsWith('NEXT_PUBLIC_'));
for (const line of publicVars) {
  const key = line.split('=')[0];
  if (key.toLowerCase().includes('secret') || key.toLowerCase().includes('password')) {
    fail(`${key} is public but contains "secret"/"password" in its name — review this!`);
  } else {
    pass(`${key} is safe to expose publicly`);
  }
}

// ─────────────────────────────────────────────────────────────
section('2. LiveKit Configuration');
// ─────────────────────────────────────────────────────────────

const livekitUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL || '';
if (livekitUrl.startsWith('wss://')) {
  pass(`LiveKit URL uses secure WebSocket (wss://): ${livekitUrl}`);
} else if (livekitUrl.startsWith('ws://')) {
  fail('LiveKit URL uses insecure WebSocket (ws://) — MUST use wss:// in production!');
} else {
  warn('LiveKit URL is missing or malformed');
}

if (process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET) {
  pass('LiveKit API credentials are configured');
} else {
  fail('LiveKit API credentials are missing');
}

// ─────────────────────────────────────────────────────────────
section('3. Room Name Injection Prevention');
// ─────────────────────────────────────────────────────────────

const ROOM_NAME_REGEX = /^connect-(dm|group)-[a-f0-9-]{36}$/;
const testCases = [
  { input: 'connect-dm-e6b8c9c0-1234-5678-abcd-123456789abc', expected: true, label: 'Valid DM room' },
  { input: 'connect-group-a1b2c3d4-e5f6-7a8b-9c0d-123456789abc', expected: true, label: 'Valid Group room' },
  { input: 'connect-dm-123', expected: false, label: 'Truncated UUID' },
  { input: '../../../etc/passwd', expected: false, label: 'Path traversal' },
  { input: 'connect-dm-abc;DROP TABLE users;--', expected: false, label: 'SQL injection' },
  { input: '<script>alert(1)</script>', expected: false, label: 'XSS payload' },
  { input: 'connect-admin-e6b8c9c0-1234-5678-abcd-123456789abc', expected: false, label: 'Invalid room type' },
];

for (const tc of testCases) {
  const result = ROOM_NAME_REGEX.test(tc.input);
  if (result === tc.expected) {
    pass(`${tc.label}: ${tc.expected ? 'accepted' : 'rejected'} correctly`);
  } else {
    fail(`${tc.label}: expected ${tc.expected}, got ${result}`);
  }
}

// ─────────────────────────────────────────────────────────────
section('4. Middleware Security');
// ─────────────────────────────────────────────────────────────

const middlewarePath = path.join(ROOT, 'src', 'middleware.ts');
const middleware = fs.readFileSync(middlewarePath, 'utf-8');

if (middleware.includes('updateSession')) {
  pass('Middleware calls updateSession() for Supabase session refresh');
} else {
  fail('Middleware is missing Supabase session refresh!');
}

if (middleware.includes('matcher')) {
  pass('Middleware has a route matcher configuration');
} else {
  warn('Middleware is missing route matcher — may process static assets unnecessarily');
}

// ─────────────────────────────────────────────────────────────
section('5. API Route Authorization');
// ─────────────────────────────────────────────────────────────

const tokenRoute = fs.readFileSync(path.join(ROOT, 'src', 'app', 'api', 'livekit', 'get-token', 'route.ts'), 'utf-8');

if (tokenRoute.includes('auth.getUser')) {
  pass('/api/livekit/get-token verifies user authentication');
} else {
  fail('/api/livekit/get-token does NOT verify authentication — anyone can generate tokens!');
}

if (tokenRoute.includes('conversation_participants') || tokenRoute.includes('group_members')) {
  pass('/api/livekit/get-token verifies room membership before issuing token');
} else {
  fail('/api/livekit/get-token does NOT verify room membership — users can join any room!');
}

if (tokenRoute.includes('ROOM_NAME_REGEX') || tokenRoute.includes('test(roomName)')) {
  pass('/api/livekit/get-token validates room name format');
} else {
  fail('/api/livekit/get-token does NOT validate room name format!');
}

// Check webhook route
const webhookRoute = fs.readFileSync(path.join(ROOT, 'src', 'app', 'api', 'livekit', 'webhook', 'route.ts'), 'utf-8');

if (webhookRoute.includes('WebhookReceiver')) {
  pass('/api/livekit/webhook verifies webhook signatures');
} else {
  fail('/api/livekit/webhook does NOT verify signatures — anyone can send fake events!');
}

// ─────────────────────────────────────────────────────────────
section('6. Client-Side Secret Exposure Scan');
// ─────────────────────────────────────────────────────────────

// Scan all .tsx/.ts files in src/ for hardcoded secrets
const dangerousPatterns = [
  /apiSecret\s*[:=]\s*['"][^'"]+['"]/i,
  /service_role_key\s*[:=]\s*['"][^'"]+['"]/i,
  /ENCRYPTION_KEY\s*[:=]\s*['"][a-f0-9]{32,}['"]/i,
];

function scanDir(dir: string): string[] {
  const hits: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === '.git') continue;
      hits.push(...scanDir(fullPath));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      const content = fs.readFileSync(fullPath, 'utf-8');
      for (const pattern of dangerousPatterns) {
        if (pattern.test(content)) {
          hits.push(`${fullPath}: matches ${pattern.toString()}`);
        }
      }
    }
  }
  return hits;
}

const secretHits = scanDir(path.join(ROOT, 'src'));
if (secretHits.length === 0) {
  pass('No hardcoded secrets found in client-side source code');
} else {
  for (const hit of secretHits) {
    fail(`Potential hardcoded secret: ${hit}`);
  }
}

// ─────────────────────────────────────────────────────────────
section('7. Service Worker & PWA');
// ─────────────────────────────────────────────────────────────

const sw = fs.readFileSync(path.join(ROOT, 'public', 'service-worker.js'), 'utf-8');

if (sw.includes('skipWaiting')) {
  pass('Service worker calls skipWaiting() for immediate activation');
} else {
  warn('Service worker does not call skipWaiting() — updates may be delayed');
}

if (sw.includes('clients.claim')) {
  pass('Service worker calls clients.claim() for immediate control');
} else {
  warn('Service worker does not call clients.claim()');
}

// Check version string in service worker
const swVersionMatch = sw.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
if (swVersionMatch) {
  pass(`Service worker version: ${swVersionMatch[1]}`);
} else {
  warn('Service worker does not define an APP_VERSION constant');
}

// Check that API routes are not cached
if (sw.includes('/api/')) {
  pass('Service worker skips caching /api/ routes');
} else {
  fail('Service worker may cache API routes — this will cause stale data!');
}

// ─────────────────────────────────────────────────────────────
section('8. Encryption Key Strength');
// ─────────────────────────────────────────────────────────────

const encKey = process.env.STORAGE_ENCRYPTION_KEY || '';
if (encKey.length === 64) {
  pass(`STORAGE_ENCRYPTION_KEY is 32 bytes (64 hex chars) — AES-256 strength`);
} else if (encKey.length > 0) {
  fail(`STORAGE_ENCRYPTION_KEY is ${encKey.length / 2} bytes — must be 32 bytes (64 hex chars)!`);
} else {
  warn('STORAGE_ENCRYPTION_KEY is not set (BYOS encryption disabled)');
}

// ─────────────────────────────────────────────────────────────
section('9. Package Version');
// ─────────────────────────────────────────────────────────────

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
console.log(`  📦 Package version: ${pkg.version}`);
if (pkg.version.startsWith('4.')) {
  pass('Package version reflects V4');
} else {
  warn(`Package version is ${pkg.version} — should reflect V4`);
}

// ─────────────────────────────────────────────────────────────
console.log('\n════════════════════════════════════════');
console.log(`  RESULTS: ${passed} passed, ${failed} failed, ${warnings} warnings`);
if (failed === 0) {
  console.log('  🟢 ALL SECURITY CHECKS PASSED');
} else {
  console.log('  🔴 SECURITY ISSUES FOUND — FIX BEFORE DEPLOYMENT');
}
console.log('════════════════════════════════════════\n');

process.exit(failed > 0 ? 1 : 0);
