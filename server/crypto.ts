import crypto from 'node:crypto';

const CIPHER_ALGO = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const FORMAT_VERSION = 1;

function assertKey(key: Buffer): void {
  if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) {
    throw new Error('Encryption key must be a 32-byte Buffer.');
  }
}

/**
 * Encrypts a UTF-8 secret with AES-256-GCM.
 * Binary layout: [version (1B) | iv (12B) | authTag (16B) | ciphertext (NB)]
 */
export function encryptSecret(plaintext: string, key: Buffer): Buffer {
  assertKey(key);
  if (!plaintext) {
    throw new Error('Cannot encrypt empty secret.');
  }
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(CIPHER_ALGO, key, iv, {
    authTagLength: TAG_BYTES,
  });
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([
    Buffer.from([FORMAT_VERSION]),
    iv,
    authTag,
    encrypted,
  ]);
}

/**
 * Decrypts a binary blob produced by `encryptSecret`.
 * Throws if the version is unsupported or the GCM authentication tag fails.
 */
export function decryptSecret(blob: Buffer, key: Buffer): string {
  assertKey(key);
  if (!Buffer.isBuffer(blob) || blob.length < 1 + IV_BYTES + TAG_BYTES + 1) {
    throw new Error('Invalid encrypted payload.');
  }
  const version = blob[0];
  if (version !== FORMAT_VERSION) {
    throw new Error(`Unsupported encrypted payload version: ${version}`);
  }
  const iv = blob.subarray(1, 1 + IV_BYTES);
  const authTag = blob.subarray(1 + IV_BYTES, 1 + IV_BYTES + TAG_BYTES);
  const ciphertext = blob.subarray(1 + IV_BYTES + TAG_BYTES);

  const decipher = crypto.createDecipheriv(CIPHER_ALGO, key, iv, {
    authTagLength: TAG_BYTES,
  });
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

/** SHA-256 hex digest of an opaque token (sessions, CSRF, OAuth state). */
export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

/** CSPRNG base64url token (default 32 bytes = 256 bits of entropy). */
export function generateRandomToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('base64url');
}

/** RFC 7636 PKCE S256 verifier + challenge pair. */
export function generatePkcePair(): {
  codeVerifier: string;
  codeChallenge: string;
} {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier, 'ascii')
    .digest('base64url');
  return { codeVerifier, codeChallenge };
}

/** Compute S256 code_challenge for a given code_verifier. */
export function computePkceChallenge(codeVerifier: string): string {
  return crypto
    .createHash('sha256')
    .update(codeVerifier, 'ascii')
    .digest('base64url');
}

/** Constant-time comparison of two equal-length strings (e.g. SHA-256 hex). */
export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
