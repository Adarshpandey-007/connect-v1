import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;       // 12-byte (96-bit) IV is the NIST standard for AES-GCM
const AUTH_TAG_LENGTH = 16;  // 16-byte authentication tag for integrity

/**
 * Returns the 32-byte master encryption key from the environment.
 * Throws immediately if the key is missing or malformed.
 */
function getMasterKey(): Buffer {
  const hex = process.env.STORAGE_ENCRYPTION_KEY;
  if (!hex || hex.length !== 64) {
    throw new Error(
      'STORAGE_ENCRYPTION_KEY must be a 64-character hex string (32 bytes). ' +
      'Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
    );
  }
  return Buffer.from(hex, 'hex');
}

export interface EncryptedPayload {
  /** Hex-encoded ciphertext concatenated with the GCM auth tag */
  encrypted: string;
  /** Hex-encoded initialization vector */
  iv: string;
}

/**
 * Encrypts a plaintext secret using AES-256-GCM.
 *
 * @param plaintext - The raw secret access key to encrypt
 * @returns The encrypted payload (ciphertext + authTag) and IV, both hex-encoded
 */
export function encryptSecret(plaintext: string): EncryptedPayload {
  const masterKey = getMasterKey();
  const iv = randomBytes(IV_LENGTH);

  const cipher = createCipheriv(ALGORITHM, masterKey, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  // Store ciphertext + authTag together so they are never separated
  const combined = Buffer.concat([encrypted, authTag]);

  return {
    encrypted: combined.toString('hex'),
    iv: iv.toString('hex'),
  };
}

/**
 * Decrypts an AES-256-GCM encrypted secret.
 *
 * @param encryptedHex - Hex-encoded ciphertext + authTag (from `encryptSecret`)
 * @param ivHex        - Hex-encoded IV (from `encryptSecret`)
 * @returns The original plaintext secret access key
 * @throws If the auth tag verification fails (tampered data)
 */
export function decryptSecret(encryptedHex: string, ivHex: string): string {
  const masterKey = getMasterKey();
  const iv = Buffer.from(ivHex, 'hex');
  const combined = Buffer.from(encryptedHex, 'hex');

  if (combined.length < AUTH_TAG_LENGTH) {
    throw new Error('Ciphertext payload is too short; missing auth tag.');
  }

  // Split: everything except last 16 bytes is ciphertext; last 16 bytes is authTag
  const ciphertext = combined.subarray(0, combined.length - AUTH_TAG_LENGTH);
  const authTag = combined.subarray(combined.length - AUTH_TAG_LENGTH);

  const decipher = createDecipheriv(ALGORITHM, masterKey, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(), // Throws if auth tag verification fails
  ]);

  return decrypted.toString('utf8');
}
