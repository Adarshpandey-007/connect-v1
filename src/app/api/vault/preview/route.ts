import { NextRequest, NextResponse } from 'next/server';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { createClient } from '@/lib/supabase/server';
import { decryptSecret } from '@/lib/crypto/storage-encryption';
import { createS3Client } from '@/lib/s3/client-factory';

export const maxDuration = 60; // 1 minute timeout

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const fileId = searchParams.get('fileId');

    if (!fileId) {
      return new Response('fileId is required', { status: 400 });
    }

    // ── 1. Verify user session ────────────────────────────────
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return new Response('Unauthorized', { status: 401 });
    }

    // ── 2. Fetch vault file details ───────────────────────────
    // RLS policies verify if the user has access to this vault/file
    const { data: file, error: fileError } = await supabase
      .from('vault_files')
      .select('*')
      .eq('id', fileId)
      .single();

    if (fileError || !file) {
      return new Response('File not found or inaccessible', { status: 404 });
    }

    // Only allow previews for images (and potentially other browser-displayable files)
    const contentType = file.type || 'application/octet-stream';

    // ── 3. Fetch file content based on provider ────────────────
    let fileBuffer: Uint8Array;

    if (file.storage_provider_id) {
      // S3 / BYOS Storage Path
      const { data: provider, error: providerErr } = await supabase
        .from('storage_providers')
        .select('*')
        .eq('id', file.storage_provider_id)
        .single();

      if (providerErr || !provider) {
        return new Response('Linked storage provider not found', { status: 404 });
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

      const command = new GetObjectCommand({
        Bucket: provider.bucket_name,
        Key: file.file_url,
      });

      const s3Response = await s3Client.send(command);
      
      if (!s3Response.Body) {
        s3Client.destroy();
        return new Response('File body is empty', { status: 500 });
      }

      fileBuffer = await s3Response.Body.transformToByteArray();
      s3Client.destroy();
    } else {
      // Supabase Storage Path
      const { data, error: downloadError } = await supabase.storage
        .from('vault')
        .download(file.file_url);

      if (downloadError || !data) {
        return new Response('Failed to download file from Supabase storage', { status: 500 });
      }

      const arrayBuffer = await data.arrayBuffer();
      fileBuffer = new Uint8Array(arrayBuffer);
    }

    // ── 4. Return response with correct content-type & caching ──
    return new Response(Buffer.from(fileBuffer), {
      headers: {
        'Content-Type': contentType,
        'Content-Length': fileBuffer.length.toString(),
        'Cache-Control': 'public, max-age=3600, stale-while-revalidate=600',
      },
    });

  } catch (error: any) {
    console.error('[preview-route] Error generating file preview:', error);
    return new Response(error.message || 'Internal server error', { status: 500 });
  }
}
