import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePasswordPolicy, isPasswordCompromised } from '../../src/shared/passwordPolicy';
import {
  decryptField,
  encryptField,
  hashPassword,
  hashToken,
  signDownloadToken,
  verifyDownloadToken,
  verifyPassword,
} from './crypto';
import { generateTotpCode, generateTotpSecret, verifyTotpCode } from './mfa';
import { RollingWindowRateLimiter } from './rateLimiter';
import { resolveSafeStoragePath, scanBufferForSignatures } from './malware';
import {
  canAccessIdeaForEvaluation,
  canManageProject,
  hasPermission,
} from './rbac';

test('password policy accepts strong passphrases and blocks short/compromised passwords', () => {
  const weak = evaluatePasswordPolicy('short123');
  assert.equal(weak.isValid, false);

  const compromised = evaluatePasswordPolicy('password123456');
  assert.equal(compromised.isCompromised, true);
  assert.equal(compromised.isValid, false);
  assert.equal(isPasswordCompromised('techdastak12'), true);

  const strong = evaluatePasswordPolicy('obsidian-horizon-vault-92!');
  assert.equal(strong.isValid, true);
  assert.equal(strong.isCompromised, false);
  assert.ok(strong.score >= 3);
});

test('production refuses ephemeral encryption and signing keys', () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousFieldKey = process.env.FIELD_ENCRYPTION_KEY;
  const previousSigningSecret = process.env.SESSION_SIGNING_SECRET;

  try {
    process.env.NODE_ENV = 'production';
    delete process.env.FIELD_ENCRYPTION_KEY;
    delete process.env.SESSION_SIGNING_SECRET;

    assert.throws(() => encryptField('sensitive-data'), /FIELD_ENCRYPTION_KEY/);
    assert.throws(() => signDownloadToken('file_123', Date.now() + 60_000), /SESSION_SIGNING_SECRET/);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousFieldKey === undefined) delete process.env.FIELD_ENCRYPTION_KEY;
    else process.env.FIELD_ENCRYPTION_KEY = previousFieldKey;
    if (previousSigningSecret === undefined) delete process.env.SESSION_SIGNING_SECRET;
    else process.env.SESSION_SIGNING_SECRET = previousSigningSecret;
  }
});

test('scrypt password hashing produces unique salts and verifies accurately', () => {
  const pass = 'harbor-signal-protocol-84!';
  const hashA = hashPassword(pass);
  const hashB = hashPassword(pass);

  assert.notEqual(hashA, hashB, 'unique salt must produce distinct PHC hashes');
  assert.equal(verifyPassword(pass, hashA).valid, true);
  assert.equal(verifyPassword('wrong-password-12345', hashA).valid, false);
  assert.notEqual(hashToken('raw-token'), 'raw-token');
});

test('AES-256-GCM field encryption round-trips cleanly and detects tampering', () => {
  const secret = 'JBSWY3DPEHPK3PXP';
  const encrypted = encryptField(secret);
  assert.ok(encrypted.startsWith('v1:'));
  assert.ok(!encrypted.includes(secret));
  assert.equal(decryptField(encrypted), secret);

  const tampered = encrypted.slice(0, -2) + (encrypted.endsWith('AA') ? 'BB' : 'AA');
  assert.throws(() => decryptField(tampered));
});

test('HMAC signed download tokens validate expiry and reject tampering', () => {
  const future = Date.now() + 60_000;
  const past = Date.now() - 1000;
  const validToken = signDownloadToken('file_abc', future);
  const expiredToken = signDownloadToken('file_abc', past);

  assert.equal(verifyDownloadToken('file_abc', validToken), true);
  assert.equal(verifyDownloadToken('file_other', validToken), false);
  assert.equal(verifyDownloadToken('file_abc', expiredToken), false);
});

test('RFC 6238 TOTP MFA generates and verifies 6-digit codes with drift tolerance', () => {
  const secret = generateTotpSecret();
  const now = Date.now();
  const code = generateTotpCode(secret, now);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotpCode(secret, code, now), true);
  assert.equal(verifyTotpCode(secret, code, now + 29_000), true);
  assert.equal(verifyTotpCode(secret, '000000', now + 300_000), false);
});

test('rolling-window rate limiter blocks 6th failed attempt within 60 seconds and resists IP rotation', () => {
  const limiter = new RollingWindowRateLimiter({ maxAccountAttempts: 5, maxIpAttempts: 15, windowMs: 60_000 });
  const t0 = 1_700_000_000_000;

  for (let i = 0; i < 5; i += 1) {
    assert.equal(limiter.check('user@techdastak.example', `10.0.0.${i}`, t0 + i * 1000).allowed, true);
    limiter.recordFailure('user@techdastak.example', `10.0.0.${i}`, t0 + i * 1000);
  }

  // 6th attempt from a completely new IP must STILL be blocked (account bucket)
  const sixth = limiter.check('user@techdastak.example', '192.168.99.99', t0 + 10_000);
  assert.equal(sixth.allowed, false);
  assert.equal(sixth.triggerBucket, 'account');
  assert.ok(sixth.retryAfterSeconds > 0 && sixth.retryAfterSeconds <= 60);

  // After rolling window expires, account is NOT permanently locked
  const afterWindow = limiter.check('user@techdastak.example', '192.168.99.99', t0 + 61_000);
  assert.equal(afterWindow.allowed, true);
});

test('malware upload pipeline rejects EICAR, MZ executables, mismatched PDFs, and path traversal', () => {
  const eicar = Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*');
  const eicarResult = scanBufferForSignatures(eicar, 'report.txt', 'text/plain');
  assert.equal(eicarResult.allowed, false);
  assert.equal(eicarResult.scanStatus, 'REJECTED');

  const fakeExe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]);
  assert.equal(scanBufferForSignatures(fakeExe, 'notes.txt', 'text/plain').allowed, false);

  const spoofedPdf = Buffer.from('not really a pdf');
  assert.equal(scanBufferForSignatures(spoofedPdf, 'spec.pdf', 'application/pdf').allowed, false);

  const validTxt = Buffer.from('IDEORA architecture specification review summary.');
  const cleanResult = scanBufferForSignatures(validTxt, 'summary.txt', 'text/plain');
  assert.equal(cleanResult.allowed, true);
  assert.equal(cleanResult.scanStatus, 'CLEAN');

  const safePath = resolveSafeStoragePath('/tmp/ideora-test-store', '../../etc/passwd');
  assert.equal(safePath.startsWith('/tmp/ideora-test-store/'), true);
});

test('RBAC permission matrix and ownership checks block unauthorized cross-role access', () => {
  assert.equal(hasPermission('ADMIN', 'users:approve'), true);
  assert.equal(hasPermission('MEMBER', 'users:approve'), false);
  assert.equal(hasPermission('REVIEWER', 'projects:convert'), false);
  assert.equal(hasPermission('PROJECT_LEAD', 'ideas:decide'), false);

  // Reviewer ownership check
  assert.equal(
    canAccessIdeaForEvaluation({ id: 'rev_1', role: 'REVIEWER' }, { assignedReviewerIds: ['rev_1'] }),
    true
  );
  assert.equal(
    canAccessIdeaForEvaluation({ id: 'rev_2', role: 'REVIEWER' }, { assignedReviewerIds: ['rev_1'] }),
    false
  );

  // Project lead ownership check
  assert.equal(
    canManageProject({ id: 'lead_1', role: 'PROJECT_LEAD' }, { projectLeadId: 'lead_1' }),
    true
  );
  assert.equal(
    canManageProject({ id: 'lead_2', role: 'PROJECT_LEAD' }, { projectLeadId: 'lead_1' }),
    false
  );
});
