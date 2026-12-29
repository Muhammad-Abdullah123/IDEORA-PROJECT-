import crypto from 'node:crypto';

// Memory-hard scrypt parameters (Node native, zero native-addon risk)
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SALT_BYTES = 16;

// Ephemeral keys are allowed only for local development and tests.
// Production must use stable, externally managed secrets so encrypted data and
// signed tokens remain valid across process restarts.
const fallbackFieldKey = crypto.randomBytes(32);
const fallbackSigningKey = crypto.randomBytes(32);
const MIN_SECRET_LENGTH = 32;

function deriveKey(raw: string | undefined, fallback: Buffer, purpose: string, envName: string): Buffer {
  if (raw && raw.trim().length >= MIN_SECRET_LENGTH) {
    return crypto.createHash('sha256').update(`${purpose}:${raw.trim()}`).digest();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`${envName} must be configured with at least ${MIN_SECRET_LENGTH} characters in production`);
  }
  return crypto.createHash('sha256').update(`${purpose}:${fallback.toString('hex')}`).digest();
}

export function getFieldEncryptionKey(): Buffer {
  return deriveKey(process.env.FIELD_ENCRYPTION_KEY, fallbackFieldKey, 'ideora-aes-256-gcm', 'FIELD_ENCRYPTION_KEY');
}

export function getSigningKey(): Buffer {
  return deriveKey(process.env.SESSION_SIGNING_SECRET, fallbackSigningKey, 'ideora-hmac-signing', 'SESSION_SIGNING_SECRET');
}

export function isFieldEncryptionConfigured(): boolean {
  return Boolean(process.env.FIELD_ENCRYPTION_KEY && process.env.FIELD_ENCRYPTION_KEY.trim().length >= MIN_SECRET_LENGTH);
}

export function isSessionSigningSecretConfigured(): boolean {
  return Boolean(process.env.SESSION_SIGNING_SECRET && process.env.SESSION_SIGNING_SECRET.trim().length >= MIN_SECRET_LENGTH);
}

export function assertProductionSecurityConfiguration(): void {
  if (process.env.NODE_ENV !== 'production') return;

  const missing: string[] = [];
  if (!isFieldEncryptionConfigured()) missing.push('FIELD_ENCRYPTION_KEY');
  if (!isSessionSigningSecretConfigured()) missing.push('SESSION_SIGNING_SECRET');

  if (missing.length > 0) {
    throw new Error(`Missing or weak production security secrets: ${missing.join(', ')}. Configure stable secrets before starting IDEORA.`);
  }
}

/**
 * PHC-formatted memory-hard password hash using scrypt with unique per-user random salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(SALT_BYTES);
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `$scrypt$n=${SCRYPT_N},r=${SCRYPT_R},p=${SCRYPT_P}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export function verifyPassword(password: string, storedHash: string): { valid: boolean; needsRehash: boolean } {
  const parts = storedHash.split('$');
  if (parts.length !== 5 || parts[1] !== 'scrypt') {
    return { valid: false, needsRehash: false };
  }
  const params = Object.fromEntries(
    parts[2].split(',').map((pair) => {
      const [k, v] = pair.split('=');
      return [k, Number(v)];
    })
  );
  const n = params.n;
  const r = params.r;
  const p = params.p;
  if (!n || !r || !p) {
    return { valid: false, needsRehash: false };
  }
  const salt = Buffer.from(parts[3], 'base64');
  const expected = Buffer.from(parts[4], 'base64');
  try {
    const derived = crypto.scryptSync(password, salt, expected.length, { N: n, r, p });
    const valid = derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
    const needsRehash = valid && (n < SCRYPT_N || r < SCRYPT_R || p < SCRYPT_P || expected.length < SCRYPT_KEYLEN);
    return { valid, needsRehash };
  } catch {
    return { valid: false, needsRehash: false };
  }
}

export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function safeEqualHex(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

/**
 * Authenticated field-level encryption (AES-256-GCM) with random 96-bit IV and 128-bit auth tag.
 */
export function encryptField(plaintext: string): string {
  const key = getFieldEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${ciphertext.toString('base64')}`;
}

export function decryptField(envelope: string): string {
  const parts = envelope.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Invalid encrypted field envelope');
  }
  const key = getFieldEncryptionKey();
  const iv = Buffer.from(parts[1], 'base64');
  const authTag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}

/**
 * Short-lived HMAC-signed download token for controlled, non-public file storage.
 */
export function signDownloadToken(fileId: string, expiresAtMs: number): string {
  const payload = `${fileId}.${expiresAtMs}`;
  const sig = crypto.createHmac('sha256', getSigningKey()).update(payload).digest('base64url');
  return `${expiresAtMs}.${sig}`;
}

export function verifyDownloadToken(fileId: string, token: string): boolean {
  const [expStr, sig] = token.split('.');
  if (!expStr || !sig) return false;
  const expiresAtMs = Number(expStr);
  if (!Number.isFinite(expiresAtMs) || Date.now() > expiresAtMs) return false;
  const expectedSig = crypto
    .createHmac('sha256', getSigningKey())
    .update(`${fileId}.${expiresAtMs}`)
    .digest('base64url');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function generateInvitationCode(rolePrefix: string): string {
  const random = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `IDR-${rolePrefix}-${random.slice(0, 4)}-${random.slice(4, 8)}-${random.slice(8, 12)}`;
}

export function maskInvitationCode(code: string): string {
  if (code.length <= 8) return '****';
  return `${code.slice(0, 8)}••••${code.slice(-4)}`;
}
