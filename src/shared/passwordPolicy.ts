export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

// Curated subset of high-frequency compromised passwords & predictable patterns
const COMPROMISED_PASSWORD_SET = new Set([
  'password1234',
  'password12345',
  'password123456',
  '123456789012',
  '1234567890123',
  'qwertyuiop12',
  'qwerty123456',
  'letmein12345',
  'welcome12345',
  'admin1234567',
  'administrator',
  'ideora123456',
  'techdastak12',
  'changeme1234',
  'iloveyou1234',
  'trustno11234',
  'monkey123456',
  'dragon123456',
  'baseball1234',
  'football1234',
  'superman1234',
  'sunshine1234',
  'passphrase12',
  'master123456',
  'abc123456789',
  '000000000000',
  '111111111111',
  'aaaaaaaaaaaa',
]);

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Very weak' | 'Weak' | 'Fair' | 'Strong' | 'Very strong';
  entropyBits: number;
  isValid: boolean;
  isCompromised: boolean;
  issues: string[];
}

export function isPasswordCompromised(password: string, contextHints: string[] = []): boolean {
  const normalized = password.trim().toLowerCase();
  if (COMPROMISED_PASSWORD_SET.has(normalized)) return true;
  if (/^(.)\1{5,}$/.test(normalized)) return true;
  if (/^(?:012345|123456|234567|345678|456789|abcdef|qwerty|asdfgh|zxcvbn)/i.test(normalized) && normalized.length < 16) {
    return true;
  }
  const stripped = normalized.replace(/[^a-z0-9]/g, '');
  if (COMPROMISED_PASSWORD_SET.has(stripped)) return true;
  for (const hint of contextHints) {
    const clean = hint.trim().toLowerCase();
    if (clean.length >= 4 && normalized.includes(clean) && normalized.length < 18) {
      return true;
    }
  }
  return false;
}

export function estimatePasswordEntropy(password: string): number {
  if (!password) return 0;
  let charset = 0;
  if (/[a-z]/.test(password)) charset += 26;
  if (/[A-Z]/.test(password)) charset += 26;
  if (/[0-9]/.test(password)) charset += 10;
  if (/[^a-zA-Z0-9\s]/.test(password)) charset += 32;
  if (/\s/.test(password)) charset += 4;
  if (charset === 0) return 0;

  // Discount repeated characters gently
  const uniqueChars = new Set(password).size;
  const diversityFactor = Math.min(1, 0.35 + (uniqueChars / Math.min(password.length, 20)) * 0.65);
  return Math.round(password.length * Math.log2(charset) * diversityFactor);
}

export function evaluatePasswordPolicy(
  password: string,
  contextHints: string[] = []
): PasswordStrengthResult {
  const issues: string[] = [];

  if (password.length < MIN_PASSWORD_LENGTH) {
    issues.push(`Use at least ${MIN_PASSWORD_LENGTH} characters (passphrases are encouraged).`);
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    issues.push(`Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`);
  }

  const compromised = password.length > 0 && isPasswordCompromised(password, contextHints);
  if (compromised) {
    issues.push('This password matches a known compromised or overly predictable pattern.');
  }

  const entropyBits = estimatePasswordEntropy(password);
  const uniqueChars = new Set(password).size;

  if (password.length >= MIN_PASSWORD_LENGTH && uniqueChars < 5) {
    issues.push('Include a wider variety of distinct characters or words.');
  }

  let score: 0 | 1 | 2 | 3 | 4 = 0;
  if (password.length === 0) {
    score = 0;
  } else if (compromised || password.length < 8 || entropyBits < 36) {
    score = 0;
  } else if (password.length < MIN_PASSWORD_LENGTH || entropyBits < 52) {
    score = 1;
  } else if (entropyBits < 68) {
    score = 2;
  } else if (entropyBits < 88) {
    score = 3;
  } else {
    score = 4;
  }

  const labels: Record<0 | 1 | 2 | 3 | 4, PasswordStrengthResult['label']> = {
    0: 'Very weak',
    1: 'Weak',
    2: 'Fair',
    3: 'Strong',
    4: 'Very strong',
  };

  return {
    score,
    label: labels[score],
    entropyBits,
    isValid: issues.length === 0,
    isCompromised: compromised,
    issues,
  };
}
