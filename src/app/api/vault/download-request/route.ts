import { NextRequest, NextResponse } from 'next/server';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createClient } from '@/lib/supabase/server';
import { decryptSecret } from '@/lib/crypto/storage-encryption';
import { createS3Client } from '@/lib/s3/client-factory';

export async function POST(req: NextRequest) {
  try {
    const { fileId } = await req.json();
    if (!fileId) {
      return NextResponse.json({ error: 'fileId required' }, { status: 400 });
    }

    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Fetch vault file details (RLS policies verify vault membership)
    const { data: file, error: fileError } = await supabase
      .from('vault_files')
      .select('*')
      .eq('id', fileId)
      .single();

    if (fileError || !file) {
      return NextResponse.json({ error: 'File not found or inaccessible' }, { status: 404 });
    }

    // Update last_accessed_at (debounce handled by database)
    try {
      await supabase.rpc('touch_vault_file', { p_file_id: file.id });
    } catch (rpcErr) {
      console.warn('[download-request] touch_vault_file rpc fail:', rpcErr);
    }

    // Record download audit log entry
    await supabase.from('audit_logs').insert({
      event_type: 'FILE_DOWNLOAD',
      user_id: user.id,
      target_id: file.id,
      metadata: {
        file_url: file.file_url,
        file_size: file.size,
        vault_id: file.vault_id
      }
    });

    if (file.storage_provider_id) {
      // S3 BYOS File
      const { data: provider, error: providerErr } = await supabase
        .from('storage_providers')
        .select('*')
        .eq('id', file.storage_provider_id)
        .single();

      if (providerErr || !provider) {
        return NextResponse.json({ error: 'Linked storage provider not found' }, { status: 404 });
      }

      const secretAccessKey = decryptSecret(
        provider.secret_key_encrypted,
        provider.iv
      );

      const s3Client = createS3Client({
        providerType: provider.provider_type,
        region: provider.region,
        endpointUrl: provider.endpoint_url,
        accessKeyId: provider.access_key_id,
        secretAccessKey,
      });

      // Encode filename safely in Content-Disposition header
      const encodedFilename = encodeURIComponent(file.file_name || file.file_url.split('/').pop() || 'download');

      const command = new GetObjectCommand({
        Bucket: provider.bucket_name,
        Key: file.file_url,
        ResponseContentDisposition: `attachment; filename*=UTF-8''${encodedFilename}`,
      });

      const signedUrl = await getSignedUrl(s3Client, command, {
        expiresIn: 60, // Valid for 1 minute
      });

      s3Client.destroy();

      return NextResponse.json({ signedUrl });
    } else {
      // Default Supabase Storage File
      const { data, error } = await supabase.storage
        .from('vault')
        .createSignedUrl(file.file_url, 60);

      if (error) throw error;

      return NextResponse.json({ signedUrl: data.signedUrl });
    }

  } catch (error: any) {
    console.error('[download-request] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
