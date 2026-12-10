import { NextRequest, NextResponse } from 'next/server';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { createClient } from '@/lib/supabase/server';
import { resolveS3ClientForProvider, verifyVaultUploadAccess } from '@/lib/vault/access';

const MAX_FILE_SIZE = 10 * 1024 * 1024 * 1024; // 10 GB

// App Router route segment config
export const maxDuration = 300; // 5 minute timeout for large file uploads

export async function POST(req: NextRequest) {
  try {
    // ── 1. Verify user session ────────────────────────────────
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // ── 2. Parse multipart form data ──────────────────────────
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const vaultId = formData.get('vaultId') as string | null;
    const objectKey = formData.get('objectKey') as string | null;
    const storageProviderId = formData.get('storageProviderId') as string | null;

    if (!file || !vaultId || !objectKey || !storageProviderId) {
      return NextResponse.json(
        { error: 'Missing required fields: file, vaultId, objectKey, storageProviderId' },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: 'File size exceeds maximum allowed size of 10 GB' },
        { status: 413 }
      );
    }

    const expectedPrefix = `connect-vault/${vaultId}/`;
    if (!objectKey.startsWith(expectedPrefix) || objectKey.includes('..')) {
      return NextResponse.json(
        { error: 'Invalid objectKey path prefix' },
        { status: 400 }
      );
    }

    // ── 3. Check 3-tier vault upload permissions (BYOS restricted to personal vault) ──
    const { vault, errorStatus, errorMessage } = await verifyVaultUploadAccess(
      supabase,
      vaultId,
      user.id
    );

    if (!vault) {
      return NextResponse.json({ error: errorMessage }, { status: errorStatus || 403 });
    }

    if (vault.type !== 'personal') {
      return NextResponse.json(
        { error: 'Shared DM and Group vaults use managed storage rather than personal BYOS providers' },
        { status: 400 }
      );
    }

    // ── 4. Verify the storage provider belongs to this user ───
    const resolved = await resolveS3ClientForProvider(supabase, storageProviderId, {
      requireOwnerUserId: user.id,
    });

    if (!resolved) {
      return NextResponse.json({ error: 'Storage provider not found or inactive' }, { status: 404 });
    }

    const { s3Client, bucketName, providerId } = resolved;

    // ── 5. Stream file bytes to S3 provider ───────────────────
    const fileBuffer = await file.arrayBuffer();

    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: objectKey,
      Body: Buffer.from(fileBuffer),
      ContentType: file.type || 'application/octet-stream',
      ContentLength: file.size,
    });

    await s3Client.send(command);
    s3Client.destroy(); // Release credentials immediately

    // ── 6. Return success with the object key ─────────────────
    return NextResponse.json({
      success: true,
      objectKey,
      storageProviderId: providerId,
    });

  } catch (error: any) {
    console.error('[upload-proxy] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
