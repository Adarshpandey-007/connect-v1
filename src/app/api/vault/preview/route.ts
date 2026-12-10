import { NextRequest } from 'next/server';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { createClient } from '@/lib/supabase/server';
import { isSafeInlineMime, isValidUuid, resolveS3ClientForProvider } from '@/lib/vault/access';

export const maxDuration = 60; // 1 minute timeout

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const fileId = searchParams.get('fileId');

    if (!isValidUuid(fileId)) {
      return new Response('Valid fileId UUID is required', { status: 400 });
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

    const contentType = file.type || 'application/octet-stream';

    // ── 3. Fetch file content based on provider ────────────────
    let fileBuffer: Uint8Array;

    if (file.storage_provider_id) {
      const resolved = await resolveS3ClientForProvider(supabase, file.storage_provider_id, {
        allowSharedFallback: true,
      });

      if (!resolved) {
        return new Response('Linked storage provider not found', { status: 404 });
      }

      const { s3Client, bucketName } = resolved;
      const command = new GetObjectCommand({
        Bucket: bucketName,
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
      const { data, error: downloadError } = await supabase.storage
        .from('vault')
        .download(file.file_url);

      if (downloadError || !data) {
        return new Response('Failed to download file from Supabase storage', { status: 500 });
      }

      const arrayBuffer = await data.arrayBuffer();
      fileBuffer = new Uint8Array(arrayBuffer);
    }

    // ── 4. Return response with strict private caching & XSS protection ──
    const safeName = encodeURIComponent(file.file_name || file.file_url.split('/').pop() || 'file');
    const headers: Record<string, string> = {
      'Content-Type': contentType,
      'Content-Length': fileBuffer.length.toString(),
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    };

    if (!isSafeInlineMime(contentType)) {
      headers['Content-Disposition'] = `attachment; filename*=UTF-8''${safeName}`;
    }

    return new Response(Buffer.from(fileBuffer), { headers });

  } catch (error: any) {
    console.error('[preview-route] Error generating file preview:', error);
    return new Response(error.message || 'Internal server error', { status: 500 });
  }
}
