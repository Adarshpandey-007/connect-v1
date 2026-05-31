import { NextRequest, NextResponse } from 'next/server';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { createClient } from '@/lib/supabase/server';
import { decryptSecret } from '@/lib/crypto/storage-encryption';
import { createS3Client } from '@/lib/s3/client-factory';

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

    // ── 3. Check vault access permissions ─────────────────────
    const { data: vault, error: vaultError } = await supabase
      .from('vaults')
      .select('owner_id')
      .eq('id', vaultId)
      .single();

    if (vaultError || !vault) {
      return NextResponse.json({ error: 'Vault not found' }, { status: 404 });
    }

    if (vault.owner_id !== user.id) {
      const { data: perm } = await supabase
        .from('vault_permissions')
        .select('access_level')
        .eq('vault_id', vaultId)
        .eq('user_id', user.id)
        .single();

      if (!perm || perm.access_level === 'viewer') {
        return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
      }
    }

    // ── 4. Verify the storage provider belongs to this user ───
    const { data: provider, error: providerError } = await supabase
      .from('storage_providers')
      .select('*')
      .eq('id', storageProviderId)
      .eq('user_id', user.id)
      .eq('is_active', true)
      .single();

    if (providerError || !provider) {
      return NextResponse.json({ error: 'Storage provider not found or inactive' }, { status: 404 });
    }

    // ── 5. Decrypt credentials & build S3 client ─────────────
    const secretAccessKey = decryptSecret(provider.secret_key_encrypted, provider.iv);

    const s3Client = createS3Client({
      providerType: provider.provider_type,
      region: provider.region,
      endpointUrl: provider.endpoint_url,
      accessKeyId: provider.access_key_id,
      secretAccessKey,
    });

    // ── 6. Stream file bytes to S3 provider ───────────────────
    const fileBuffer = await file.arrayBuffer();

    const command = new PutObjectCommand({
      Bucket: provider.bucket_name,
      Key: objectKey,
      Body: Buffer.from(fileBuffer),
      ContentType: file.type || 'application/octet-stream',
      ContentLength: file.size,
    });

    await s3Client.send(command);
    s3Client.destroy(); // Release credentials immediately

    // ── 7. Return success with the object key ─────────────────
    return NextResponse.json({
      success: true,
      objectKey,
      storageProviderId: provider.id,
    });

  } catch (error: any) {
    console.error('[upload-proxy] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
