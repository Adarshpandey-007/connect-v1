/**
 * Local Encrypted Vault Cache using IndexedDB and Web Crypto API (AES-GCM-256)
 * Works in both Browser Window and Service Worker contexts.
 */

const DB_NAME = 'connect-vault-cache';
const DB_VERSION = 1;

export interface CachedFileRecord {
  fileId: string;
  encryptedData: ArrayBuffer;
  iv: Uint8Array;
  type: string;
  fileName: string;
  size: number;
}

export function initCacheDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // Check if indexedDB is supported
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this environment'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('files')) {
        db.createObjectStore('files', { keyPath: 'fileId' });
      }
      if (!db.objectStoreNames.contains('keys')) {
        db.createObjectStore('keys', { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function getCrypto(): Crypto {
  if (typeof crypto !== 'undefined') return crypto;
  if (typeof window !== 'undefined' && window.crypto) return window.crypto;
  if (typeof self !== 'undefined' && self.crypto) return self.crypto;
  throw new Error('Web Crypto API is not supported in this environment');
}

export async function getOrCreateMasterKey(): Promise<CryptoKey> {
  const db = await initCacheDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('keys', 'readwrite');
    const store = tx.objectStore('keys');
    const getReq = store.get('master-key');

    getReq.onsuccess = async () => {
      if (getReq.result && getReq.result.key) {
        resolve(getReq.result.key as CryptoKey);
      } else {
        try {
          const cryptoObj = getCrypto();
          const newKey = await cryptoObj.subtle.generateKey(
            { name: 'AES-GCM', length: 256 },
            true,
            ['encrypt', 'decrypt']
          );
          const putReq = store.put({ id: 'master-key', key: newKey });
          putReq.onsuccess = () => resolve(newKey);
          putReq.onerror = () => reject(putReq.error);
        } catch (err) {
          reject(err);
        }
      }
    };

    getReq.onerror = () => reject(getReq.error);
  });
}

export async function encryptAndCacheFile(
  fileId: string,
  arrayBuffer: ArrayBuffer,
  type: string,
  fileName: string
): Promise<void> {
  try {
    const key = await getOrCreateMasterKey();
    const cryptoObj = getCrypto();
    const iv = cryptoObj.getRandomValues(new Uint8Array(12));

    const encryptedData = await cryptoObj.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      arrayBuffer
    );

    const db = await initCacheDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite');
      const store = tx.objectStore('files');
      const putReq = store.put({
        fileId,
        encryptedData,
        iv,
        type,
        fileName,
        size: arrayBuffer.byteLength,
      });

      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    });
  } catch (err) {
    console.error('Failed to encrypt and cache file:', err);
    throw err;
  }
}

export async function getCachedFile(
  fileId: string
): Promise<{ blob: Blob; type: string; fileName: string } | null> {
  try {
    const db = await initCacheDB();
    const cachedRecord = await new Promise<CachedFileRecord | undefined>((resolve, reject) => {
      const tx = db.transaction('files', 'readonly');
      const store = tx.objectStore('files');
      const getReq = store.get(fileId);
      getReq.onsuccess = () => resolve(getReq.result);
      getReq.onerror = () => reject(getReq.error);
    });

    if (!cachedRecord) return null;

    const key = await getOrCreateMasterKey();
    const cryptoObj = getCrypto();
    const decryptedBuffer = await cryptoObj.subtle.decrypt(
      { name: 'AES-GCM', iv: cachedRecord.iv as any },
      key,
      cachedRecord.encryptedData
    );

    const blob = new Blob([decryptedBuffer], { type: cachedRecord.type });
    return {
      blob,
      type: cachedRecord.type,
      fileName: cachedRecord.fileName,
    };
  } catch (err) {
    console.warn('Cached file not found or decryption failed for ID:', fileId, err);
    return null;
  }
}
