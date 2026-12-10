import { createClient, createAdminClient } from '@/lib/supabase/server';
import { NextRequest, NextResponse } from 'next/server';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { isValidUuid, resolveS3ClientForProvider } from '@/lib/vault/access';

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

    if (!Array.isArray(fileIds) || fileIds.length === 0 || fileIds.length > 100) {
      return NextResponse.json(
        { error: 'fileIds must be an array containing 1-100 entries' },
        { status: 400 }
      );
    }

    const validIds = fileIds.filter((id) => isValidUuid(id));
    if (validIds.length !== fileIds.length) {
      return NextResponse.json({ error: 'All fileIds must be valid UUIDs' }, { status: 400 });
    }

    // 1. Delete metadata rows FIRST under Postgres RLS (can_delete_vault_file).
    // Only rows the caller is explicitly authorized to delete are removed & returned.
    const { data: deletedFiles, error: dbDeleteError } = await supabase
      .from('vault_files')
      .delete()
      .in('id', validIds)
      .select('id, file_url, size, vault_id, storage_provider_id');

    if (dbDeleteError) {
      console.error('[batch-delete] DB delete error:', dbDeleteError);
      return NextResponse.json({ error: 'Failed to delete target files' }, { status: 500 });
    }

    if (!deletedFiles || deletedFiles.length === 0) {
      return NextResponse.json(
        { error: 'Insufficient permissions or target files not found' },
        { status: 403 }
      );
    }

    const storageClient = createAdminClient() || supabase;
    let deletedCount = 0;
    let reclaimedBytes = 0;
    const errors: string[] = [];

    // 2. Clean up physical objects ONLY for database rows that were actually deleted
    for (const file of deletedFiles) {
      try {
        if (file.storage_provider_id) {
          const resolved = await resolveS3ClientForProvider(supabase, file.storage_provider_id, {
            allowSharedFallback: true,
          });
          if (!resolved) {
            throw new Error(`S3 Storage provider ${file.storage_provider_id} not found or inaccessible`);
          }

          const { s3Client, bucketName } = resolved;
          await s3Client.send(
            new DeleteObjectCommand({
              Bucket: bucketName,
              Key: file.file_url,
            })
          );
          s3Client.destroy();
        } else {
          const { error: storageError } = await storageClient.storage
            .from('vault')
            .remove([file.file_url]);

          if (storageError) throw storageError;
        }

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
        reclaimedBytes += Number(file.size || 0);
      } catch (err: any) {
        console.error(`[batch-delete] Storage cleanup failed for file ${file.id}:`, err);
        errors.push(`Storage cleanup failed for ${file.file_url}: ${err.message || 'Unknown error'}`);
      }
    }

    // 3. Refresh materialized view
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
