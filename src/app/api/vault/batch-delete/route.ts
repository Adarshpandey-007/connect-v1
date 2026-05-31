import { createClient } from '@/lib/supabase/server';
import { NextRequest, NextResponse } from 'next/server';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { decryptSecret } from '@/lib/crypto/storage-encryption';
import { createS3Client } from '@/lib/s3/client-factory';

interface BatchDeleteBody {
  fileIds: string[];
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body: BatchDeleteBody = await request.json();
    const { fileIds } = body;

    if (!fileIds || fileIds.length === 0 || fileIds.length > 100) {
      return NextResponse.json(
        { error: 'fileIds must contain 1-100 entries' },
        { status: 400 }
      );
    }

    // 1. Fetch all target files (RLS will enforce visibility)
    const { data: files, error: fetchError } = await supabase
      .from('vault_files')
      .select('id, file_url, size, vault_id, uploaded_by, storage_provider_id')
      .in('id', fileIds);

    if (fetchError || !files) {
      console.error('[batch-delete] fetch files error:', fetchError);
      return NextResponse.json({ error: 'Failed to fetch target files' }, { status: 500 });
    }

    let deletedCount = 0;
    let reclaimedBytes = 0;
    const errors: string[] = [];

    for (const file of files) {
      try {
        // 2. Delete from physical storage
        if (file.storage_provider_id) {
          // Fetch provider credentials to delete from S3
          const { data: provider, error: providerErr } = await supabase
            .from('storage_providers')
            .select('*')
            .eq('id', file.storage_provider_id)
            .single();

          if (providerErr || !provider) {
            throw new Error(`S3 Storage provider ${file.storage_provider_id} not found or inaccessible`);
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

          await s3Client.send(
            new DeleteObjectCommand({
              Bucket: provider.bucket_name,
              Key: file.file_url, // Object key is stored in file_url for BYOS
            })
          );

          s3Client.destroy();
        } else {
          // Default Supabase Storage
          const { error: storageError } = await supabase.storage
            .from('vault')
            .remove([file.file_url]);

          if (storageError) throw storageError;
        }

        // 3. Delete from database
        const { error: dbDeleteError } = await supabase
          .from('vault_files')
          .delete()
          .eq('id', file.id);

        if (dbDeleteError) throw dbDeleteError;

        // 4. Record audit log entry (Zero-Trust framework)
        await supabase
          .from('audit_logs')
          .insert({
            event_type: 'FILE_DELETE',
            user_id: user.id,
            target_id: file.id,
            metadata: {
              file_url: file.file_url,
              file_size: file.size,
              vault_id: file.vault_id,
            },
          });

        deletedCount++;
        reclaimedBytes += Number(file.size);
      } catch (err: any) {
        console.error(`[batch-delete] Failed to delete file ${file.id}:`, err);
        errors.push(`Failed to delete ${file.file_url}: ${err.message || 'Unknown error'}`);
      }
    }

    // 5. Refresh materialized view
    try {
      await supabase.rpc('refresh_storage_stats');
    } catch (rpcErr) {
      console.warn('[batch-delete] Failed to refresh stats view concurrently:', rpcErr);
    }

    return NextResponse.json({
      success: true,
      deleted: deletedCount,
      reclaimedBytes,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (error: any) {
    console.error('[batch-delete] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
