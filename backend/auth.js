const crypto = require('node:crypto');

const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };

let ephemeralFallbackSecret = null;

function getAuthSecret() {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.trim().length >= 16) {
    return process.env.AUTH_SECRET.trim();
  }
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim()) {
    // Deriva um segredo determinístico caso AUTH_SECRET ainda não tenha sido configurado no ambiente
    return crypto
      .createHash('sha256')
      .update(`centrcifr-session-v1:${process.env.DATABASE_URL.trim()}`)
      .digest('hex');
  }
  if (!ephemeralFallbackSecret) {
    ephemeralFallbackSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralFallbackSecret;
}

/**
 * Gera hash seguro de senha usando scrypt com salt aleatório de 16 bytes.
 */
function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plainPassword), salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

/**
 * Compara senha em texto plano contra hash armazenado usando tempo constante (timingSafeEqual).
 */
function verifyPassword(plainPassword, storedHash) {
  if (typeof plainPassword !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const derived = crypto.scryptSync(plainPassword, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch (_err) {
    return false;
  }
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

function signHmac(data) {
  return crypto
    .createHmac('sha256', getAuthSecret())
    .update(data)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

/**
 * Emite token assinado HMAC-SHA256 com expiração configurável.
 */
function issueSessionToken(user, { remember = false } = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSec = remember ? 60 * 60 * 24 * 7 : 60 * 60 * 24; // 7 dias ou 24 horas
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: user.id,
      usr: user.username,
      name: user.display_name || user.username,
      role: user.role || 'member',
      iat: nowSec,
      exp: nowSec + ttlSec,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signature = signHmac(signingInput);
  return {
    token: `${signingInput}.${signature}`,
    expiresAt: (nowSec + ttlSec) * 1000,
  };
}

/**
 * Valida token HMAC-SHA256 com comparação em tempo constante (timingSafeEqual).
 */
function verifySessionToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;

  const [header, payload, providedSig] = parts;
  if (!header || !payload || !providedSig) return null;

  const expectedSig = signHmac(`${header}.${payload}`);
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(payload));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed || typeof parsed.sub !== 'number' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp <= nowSec) {
      return null;
    }
    return {
      id: parsed.sub,
      username: parsed.usr,
      display_name: parsed.name || parsed.usr,
      role: parsed.role || 'member',
    };
  } catch (_err) {
    return null;
  }
}

module.exports = {
  hashPassword,
  verifyPassword,
  issueSessionToken,
  verifySessionToken,
};
