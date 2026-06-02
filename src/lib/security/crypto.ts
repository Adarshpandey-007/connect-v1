/**
 * Browser-native Cryptographic Utilities for End-to-End Encryption (E2EE)
 * Powered by Web Crypto API (AES-GCM-256 & PBKDF2)
 */

// Helper to convert ArrayBuffer to Hex string
function bufToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Helper to convert Hex string to Uint8Array
function hexToBuf(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

// Helper to convert ArrayBuffer to Base64
function bufToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

// Helper to convert Base64 to Uint8Array
function base64ToBuf(base64: string): Uint8Array {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Derives a 256-bit AES-GCM key from a passphrase and a salt (room ID bound).
 * Uses PBKDF2 with 100,000 rounds of HMAC-SHA-256.
 */
export async function deriveRoomKey(passphrase: string, roomId: string): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  
  // Create a reproducible room-specific salt to prevent cross-room dictionary key reuse attacks
  const salt = encoder.encode(roomId + '_connect_e2ee_salt_v4');

  // 1. Import raw passphrase as a key-derivation input
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  // 2. Derive the symmetric AES-GCM 256-bit key
  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    baseKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    true, // Extractable (allows transient transfers or validation checks if needed)
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts plaintext locally on the client using AES-GCM 256-bit.
 * Returns a secure formatted string containing the IV and Base64 cipher text block.
 */
export async function encryptMessage(plaintext: string, key: CryptoKey): Promise<string> {
  const encoder = new TextEncoder();
  
  // 96-bit cryptographically secure initialization vector (IV)
  const iv = window.crypto.getRandomValues(new Uint8Array(12));

  // Encrypt the encoded plaintext block
  const ciphertextBuffer = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv,
    },
    key,
    encoder.encode(plaintext)
  );

  const ivHex = bufToHex(iv.buffer);
  const ciphertextBase64 = bufToBase64(ciphertextBuffer);

  // Output as a unified, parsed envelope
  return `v4.enc.AES-GCM.IV_${ivHex}.CT_${ciphertextBase64}`;
}

/**
 * Decrypts a secure envelope cipher text block locally on the client.
 * Restores original plaintext or throws an error if integrity check fails or key is invalid.
 */
export async function decryptMessage(encryptedBody: string, key: CryptoKey): Promise<string> {
  if (!encryptedBody.startsWith('v4.enc.AES-GCM.')) {
    // Return unchanged if it is not an E2EE message envelope (e.g. legacy system or plaintext notifications)
    return encryptedBody;
  }

  try {
    // Parse the secure envelope blocks
    const match = encryptedBody.match(/v4\.enc\.AES-GCM\.IV_([0-9a-fA-F]{24})\.CT_(.+)/);
    if (!match) {
      throw new Error('Invalid E2EE cipher envelope structure.');
    }

    const [, ivHex, ciphertextBase64] = match;
    const iv = hexToBuf(ivHex);
    const ciphertext = base64ToBuf(ciphertextBase64);

    // Decrypt and authenticate the integrity tag
    const plaintextBuffer = await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as any,
      },
      key,
      ciphertext as any
    );

    return new TextDecoder().decode(plaintextBuffer);
  } catch (error) {
    console.error('Failed to decrypt local E2EE message:', error);
    throw new Error('Failed to decrypt message (possible invalid passphrase or key signature).');
  }
}
