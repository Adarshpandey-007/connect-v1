import { S3Client } from '@aws-sdk/client-s3';

export interface S3ProviderConfig {
  providerType: 'aws' | 'cloudflare_r2' | 'backblaze_b2' | 'digitalocean_spaces' | 'custom_s3';
  region: string | null;
  endpointUrl: string | null;
  accessKeyId: string;
  secretAccessKey: string; // Already decrypted, in-memory only
}

/**
 * Creates an S3Client configured for the user's chosen provider.
 * Handles provider-specific quirks (path-style, region defaults, endpoints).
 */
export function createS3Client(config: S3ProviderConfig): S3Client {
  const { providerType, region, endpointUrl, accessKeyId, secretAccessKey } = config;

  // Provider-specific defaults
  const resolvedRegion = region || getDefaultRegion(providerType);
  const resolvedEndpoint = endpointUrl || getDefaultEndpoint(providerType);

  return new S3Client({
    region: resolvedRegion,
    endpoint: resolvedEndpoint,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
    // Backblaze B2 and some providers require path-style addressing
    forcePathStyle: requiresPathStyle(providerType),
    // Disable automatic request checksums to prevent CORS preflight failures in browsers
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

function getDefaultRegion(provider: string): string {
  switch (provider) {
    case 'cloudflare_r2':
      return 'auto'; // R2 is regionless; 'auto' is the conventional value
    case 'backblaze_b2':
      return 'us-west-002'; // Common default
    default:
      return 'us-east-1';
  }
}

function getDefaultEndpoint(provider: string): string | undefined {
  // AWS S3 uses default SDK endpoint resolution; others need explicit endpoints
  switch (provider) {
    case 'aws':
      return undefined; // SDK resolves automatically
    default:
      return undefined; // Must be provided by user for non-AWS
  }
}

function requiresPathStyle(provider: string): boolean {
  // Backblaze B2 requires path-style
  return provider === 'backblaze_b2';
}
