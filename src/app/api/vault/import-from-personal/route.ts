import { NextRequest, NextResponse } from 'next/server';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import {
  isValidUuid,
  resolveS3ClientForProvider,
  verifyVaultUploadAccess,
} from '@/lib/vault/access';

interface ImportFromPersonalBody {
  sourceFileIds: string[];
  targetVaultId: string;
}

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body: ImportFromPersonalBody = await req.json();
    const { sourceFileIds, targetVaultId } = body;

    if (!Array.isArray(sourceFileIds) || sourceFileIds.length === 0 || sourceFileIds.length > 50) {
      return NextResponse.json(
        { error: 'sourceFileIds must be an array of 1-50 file IDs' },
        { status: 400 }
      );
    }

    if (!isValidUuid(targetVaultId) || sourceFileIds.some((id) => !isValidUuid(id))) {
      return NextResponse.json({ error: 'Invalid UUID in request' }, { status: 400 });
    }

    // 1. Verify caller can upload to target DM or Group vault
    const { vault: targetVault, errorStatus, errorMessage } = await verifyVaultUploadAccess(
      supabase,
      targetVaultId,
      user.id
    );

    if (!targetVault) {
      return NextResponse.json({ error: errorMessage }, { status: errorStatus || 403 });
    }

    if (targetVault.type === 'personal') {
      return NextResponse.json(
        { error: 'Target vault must be a DM Shared Vault or Group Vault' },
        { status: 400 }
      );
    }

    // 2. Fetch caller's Personal Vault ID explicitly so source files are strictly scoped
    const { data: personalVault, error: personalVaultErr } = await supabase
      .from('vaults')
      .select('id')
      .eq('owner_id', user.id)
      .eq('type', 'personal')
      .single();

    if (personalVaultErr || !personalVault) {
      return NextResponse.json({ error: 'Personal vault not found' }, { status: 404 });
    }

    // 3. Load matching source files exclusively from caller's personal vault
    const { data: sourceFiles, error: srcErr } = await supabase
      .from('vault_files')
      .select('*')
      .eq('vault_id', personalVault.id)
      .in('id', sourceFileIds);

    if (srcErr || !sourceFiles || sourceFiles.length === 0) {
      return NextResponse.json(
        { error: 'No accessible personal vault files found for import' },
        { status: 404 }
      );
    }

    const storageClient = createAdminClient() || supabase;
    const importedFiles: any[] = [];
    const errors: string[] = [];

    for (const src of sourceFiles) {
      try {
        const displayName = src.file_name || src.file_url.split('/').pop() || 'file';
        const extMatch = displayName.includes('.') ? displayName.split('.').pop() : '';
        const sanitizedExt = extMatch ? extMatch.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) : '';
        const destFileName = `${Math.random().toString(36).substring(2)}_${Date.now()}${sanitizedExt ? `.${sanitizedExt}` : ''}`;
        const destPath = `${targetVaultId}/${destFileName}`;

        if (src.storage_provider_id) {
          // Copy from caller's private BYOS S3 bucket into shared Supabase 'vault' bucket
          const resolved = await resolveS3ClientForProvider(supabase, src.storage_provider_id, {
            requireOwnerUserId: user.id,
          });
          if (!resolved) {
            throw new Error(`BYOS provider unavailable for "${displayName}"`);
          }

          const { s3Client, bucketName } = resolved;
          const s3Res = await s3Client.send(
            new GetObjectCommand({ Bucket: bucketName, Key: src.file_url })
          );
          if (!s3Res.Body) {
            s3Client.destroy();
            throw new Error(`Empty object body for "${displayName}"`);
          }

          const bytes = await s3Res.Body.transformToByteArray();
          s3Client.destroy();

          const { error: uploadErr } = await storageClient.storage
            .from('vault')
            .upload(destPath, bytes, {
              contentType: src.type || 'application/octet-stream',
              cacheControl: '3600',
              upsert: false,
            });
          if (uploadErr) throw uploadErr;
        } else {
          // Copy server-side within Supabase Storage; fallback to download+upload if needed
          const { error: copyErr } = await storageClient.storage
            .from('vault')
            .copy(src.file_url, destPath);

          if (copyErr) {
            const { data: blob, error: dlErr } = await supabase.storage
              .from('vault')
              .download(src.file_url);
            if (dlErr || !blob) throw copyErr;

            const { error: upErr } = await storageClient.storage
              .from('vault')
              .upload(destPath, blob, {
                contentType: src.type || 'application/octet-stream',
                cacheControl: '3600',
                upsert: false,
              });
            if (upErr) throw upErr;
          }
        }

        const { data: inserted, error: insertErr } = await supabase
          .from('vault_files')
          .insert({
            vault_id: targetVaultId,
            file_url: destPath,
            file_name: displayName,
            size: src.size,
            type: src.type || 'application/octet-stream',
            uploaded_by: user.id,
            file_hash: src.file_hash || null,
            source_file_id: src.id,
          })
          .select('*')
          .single();

        if (insertErr) {
          // Clean up orphaned object if metadata insert fails
          try {
            await storageClient.storage.from('vault').remove([destPath]);
          } catch {
            // Best-effort cleanup
          }
          throw insertErr;
        }

        await supabase.from('audit_logs').insert({
          event_type: 'VAULT_IMPORT',
          user_id: user.id,
          target_id: inserted.id,
          metadata: {
            source_file_id: src.id,
            source_vault_id: personalVault.id,
            target_vault_id: targetVaultId,
            file_size: src.size,
          },
        });

        importedFiles.push(inserted);
      } catch (err: any) {
        console.error(`[import-from-personal] Failed to import ${src.id}:`, err);
        errors.push(err?.message || `Failed to import ${src.file_name || src.id}`);
      }
    }

    try {
      await supabase.rpc('refresh_storage_stats');
    } catch (rpcErr) {
      console.warn('[import-from-personal] stats refresh warning:', rpcErr);
    }

    return NextResponse.json(
      {
        success: importedFiles.length > 0,
        importedCount: importedFiles.length,
        files: importedFiles,
        errors: errors.length > 0 ? errors : undefined,
      },
      { status: importedFiles.length > 0 ? 200 : 500 }
    );
  } catch (error: any) {
    console.error('[import-from-personal] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
