# IDEORA Email Protocol, Encryption & Malware Pipeline Guide

## 1. Production Email Authentication (SPF, DKIM, DMARC, TLS)

Configure these DNS records on your verified sender domain (for example, `ideora.techdastak.example`):

- **SPF (`TXT @`)**
  `v=spf1 include:_spf.your-smtp-provider.example ~all`
- **DKIM (`TXT selector._domainkey`)**
  Publish the 2048-bit RSA public key issued by your transactional SMTP provider and enable outbound signing.
- **DMARC (`TXT _dmarc`)**
  `v=DMARC1; p=reject; rua=mailto:dmarc-reports@techdastak.example; ruf=mailto:dmarc-forensic@techdastak.example; fo=1; adkim=s; aspf=s`
- **TLS**
  IDEORA enforces TLS 1.2+ (`requireTLS: true`) for SMTP connections on port `587` (or implicit TLS on port `465`).

## 2. Cryptographic Key Management

- **Passwords**: Memory-hard `scrypt` (`N=16384, r=8, p=1`, unique 16-byte random salt per user, PHC-formatted string envelope).
- **Sensitive Fields (MFA secrets)**: AES-256-GCM authenticated encryption with random 96-bit IV and 128-bit auth tag via `FIELD_ENCRYPTION_KEY`.
- **Sessions & Tokens**: Cryptographically random 256-bit tokens. Only SHA-256 hashes are persisted.
- **Rotation**: Rotate `FIELD_ENCRYPTION_KEY` and `SESSION_SIGNING_SECRET` through a managed KMS/secret manager; never commit secrets to Git.

## 3. Malware Quarantine Upload Pipeline

`Upload -> Auth Check -> Extension & MIME Allowlist -> Magic Bytes Check -> Random UUID Storage Key -> Isolated Quarantine -> EICAR / Heuristic / Optional ClamAV INSTREAM Scan -> Clean Controlled Storage or Immediate Purge -> Short-Lived HMAC Signed Download URL (re-checking auth)`
