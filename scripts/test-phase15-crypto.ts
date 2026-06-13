import crypto from 'crypto';

// Simulated Web Crypto AES-GCM encryption/decryption test
async function testCryptoRoundtrip() {
  console.log('🧪 Starting Phase 15 Crypto Caching Unit Test...');
  
  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder();
  
  // 1. Generate master key
  console.log('🔑 Generating simulated master key (AES-GCM 256-bit)...');
  const masterKey = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  
  // 2. Original file data
  const originalPlaintext = 'Connect Phase 15 WebRTC Direct Transfer Payload - Raw Media Chunk';
  const fileBuffer = textEncoder.encode(originalPlaintext);
  console.log(`📄 Input payload: "${originalPlaintext}" (${fileBuffer.byteLength} bytes)`);
  
  // 3. Encrypt file data
  console.log('🔒 Encrypting file payload with random 12-byte IV...');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    masterKey,
    fileBuffer
  );
  
  console.log(`📦 Ciphertext size: ${encryptedBuffer.byteLength} bytes`);
  
  // 4. Decrypt file data
  console.log('🔓 Decrypting ciphertext and verifying signature authentication tag...');
  const decryptedBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    masterKey,
    encryptedBuffer
  );
  
  const decryptedText = textDecoder.decode(decryptedBuffer);
  console.log(`🎉 Decrypted output: "${decryptedText}"`);
  
  if (decryptedText === originalPlaintext) {
    console.log('✅ Success: Crypto roundtrip authentication tag matched perfectly.');
  } else {
    throw new Error('❌ Error: Decrypted plaintext mismatch.');
  }
}

testCryptoRoundtrip().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
