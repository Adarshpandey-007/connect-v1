import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/security/rate-limit';

const MAX_FILE_SIZE = 10 * 1024 * 1024 * 1024; // 10 GB hard limit

interface UploadRequestBody {
  fileName: string;
  fileType: string;
  fileSize: number;
  vaultId: string;
}

export async function POST(req: NextRequest) {
  try {
    // ── 0. Edge-level Rate Limiting ───────────────────────────
    const ip = (req as any).ip || req.headers.get('x-forwarded-for') || '127.0.0.1';
    const rateLimitKey = `upload_request_${ip}`;

    const limitCheck = await checkRateLimit(rateLimitKey);
    if (!limitCheck.success) {
      return NextResponse.json(
        { error: 'Too many upload requests. Please try again in 10 minutes.' },
        {
          status: 429,
          headers: {
            'X-RateLimit-Limit': limitCheck.limit.toString(),
            'X-RateLimit-Remaining': limitCheck.remaining.toString(),
            'X-RateLimit-Reset': limitCheck.reset.toString(),
          },
        }
      );
    }

    // ── 1. Parse & validate request body ──────────────────────
    const body: UploadRequestBody = await req.json();
    const { fileName, fileType, fileSize, vaultId } = body;

    if (!fileName || !fileType || !fileSize || !vaultId) {
      return NextResponse.json(
        { error: 'Missing required fields: fileName, fileType, fileSize, vaultId' },
        { status: 400 }
      );
    }

    if (fileSize > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: `File size exceeds maximum allowed size of 10 GB` },
        { status: 413 }
      );
    }

    // ── 2. Verify user session ────────────────────────────────
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // ── 3. Check vault access permissions ─────────────────────
    const { data: vault, error: vaultError } = await supabase
      .from('vaults')
      .select('owner_id, type')
      .eq('id', vaultId)
      .single();

    if (vaultError || !vault) {
      return NextResponse.json({ error: 'Vault not found or inaccessible' }, { status: 404 });
    }

    // Verify the user has upload permissions (owner, admin, or contributor)
    if (vault.owner_id !== user.id) {
      const { data: perm } = await supabase
        .from('vault_permissions')
        .select('access_level')
        .eq('vault_id', vaultId)
        .eq('user_id', user.id)
        .single();

      if (!perm || perm.access_level === 'viewer') {
        return NextResponse.json({ error: 'Insufficient permissions to upload to this vault' }, { status: 403 });
      }
    }

    // ── 4. Fetch user's active BYOS provider ─────────────────
    // User client is perfectly authorized to select their own providers via RLS policies
    const { data: provider } = await supabase
      .from('storage_providers')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .maybeSingle();

    // ── 5A. BYOS path: return upload metadata for server-side proxy ──
    // Note: We use a server-side proxy upload (/api/vault/upload-proxy) instead of
    // a browser presigned PUT URL. This avoids CORS preflight failures on B2/S3 providers.
    if (provider) {
      // Generate a unique object key with collision-resistant naming
      const timestamp = Date.now();
      const randomSuffix = Math.random().toString(36).substring(2, 10);
      const sanitizedName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const objectKey = `connect-vault/${vaultId}/${timestamp}_${randomSuffix}_${sanitizedName}`;

      return NextResponse.json({
        provider: 'byos',
        objectKey,
        storageProviderId: provider.id,
      });
    }

    // ── 5B. Fallback: Supabase Storage ───────────────────────
    return NextResponse.json({
      provider: 'supabase',
      bucketName: 'vault',
    });

  } catch (error: any) {
    console.error('[upload-request] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
