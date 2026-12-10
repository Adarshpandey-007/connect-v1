import { SupabaseClient } from '@supabase/supabase-js';
import { S3Client } from '@aws-sdk/client-s3';
import { createAdminClient } from '@/lib/supabase/server';
import { decryptSecret } from '@/lib/crypto/storage-encryption';
import { createS3Client } from '@/lib/s3/client-factory';

export type VaultTier = 'personal' | 'dm' | 'group';

export interface AccessibleVault {
  id: string;
  owner_id: string;
  type: VaultTier;
  conversation_id: string | null;
  group_id: string | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

/**
 * Verifies the caller has upload/read access to the vault under the 3-tier rules.
 * Relies on vaults_select RLS plus explicit defense-in-depth checks.
 */
export async function verifyVaultUploadAccess(
  supabase: SupabaseClient,
  vaultId: string,
  userId: string
): Promise<{ vault: AccessibleVault | null; errorStatus?: number; errorMessage?: string }> {
  if (!isValidUuid(vaultId)) {
    return { vault: null, errorStatus: 400, errorMessage: 'Invalid vaultId format' };
  }

  const { data: vault, error: vaultError } = await supabase
    .from('vaults')
    .select('id, owner_id, type, conversation_id, group_id')
    .eq('id', vaultId)
    .single();

  if (vaultError || !vault) {
    return { vault: null, errorStatus: 404, errorMessage: 'Vault not found or inaccessible' };
  }

  if (vault.type === 'personal' && vault.owner_id !== userId) {
    return { vault: null, errorStatus: 403, errorMessage: 'Insufficient permissions to upload to this vault' };
  }

  // Ask Postgres helper directly to confirm active tier membership
  const { data: allowed, error: rpcErr } = await supabase.rpc('can_upload_vault', {
    check_vault_id: vaultId,
  });

  if (rpcErr || !allowed) {
    return { vault: null, errorStatus: 403, errorMessage: 'Insufficient permissions to upload to this vault' };
  }

  return { vault: vault as AccessibleVault };
}

/**
 * Fetches an S3 provider config and builds an authenticated S3Client.
 * Uses user-scoped RLS first, falling back to admin lookup only when already
 * authorized on a shared vault (backward-compatible with pre-v4.16 group BYOS files).
 */
export async function resolveS3ClientForProvider(
  supabase: SupabaseClient,
  providerId: string,
  options?: { allowSharedFallback?: boolean; requireOwnerUserId?: string }
): Promise<{ s3Client: S3Client; bucketName: string; providerId: string } | null> {
  let query = supabase.from('storage_providers').select('*').eq('id', providerId);
  if (options?.requireOwnerUserId) {
    query = query.eq('user_id', options.requireOwnerUserId).eq('is_active', true);
  }

  let { data: provider } = await query.maybeSingle();

  if (!provider && options?.allowSharedFallback) {
    const admin = createAdminClient();
    if (admin) {
      const res = await admin
        .from('storage_providers')
        .select('*')
        .eq('id', providerId)
        .maybeSingle();
      provider = res.data;
    }
  }

  if (!provider) return null;

  const secretAccessKey = decryptSecret(provider.secret_key_encrypted, provider.iv);
  const s3Client = createS3Client({
    providerType: provider.provider_type,
    region: provider.region,
    endpointUrl: provider.endpoint_url,
    accessKeyId: provider.access_key_id,
    secretAccessKey,
  });

  return {
    s3Client,
    bucketName: provider.bucket_name,
    providerId: provider.id,
  };
}

const SAFE_INLINE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/avif',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'audio/mp4',
  'application/pdf',
  'text/plain',
]);

export function isSafeInlineMime(mime: string | null | undefined): boolean {
  if (!mime) return false;
  const normalized = mime.split(';')[0].trim().toLowerCase();
  return SAFE_INLINE_MIME_TYPES.has(normalized);
}
