import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

const SCRYPT_PARAMS = {
  N: 16384,
  r: 8,
  p: 1,
  keylen: 64,
};

/**
 * Memory-hard password hashing using Node.js native scrypt with per-password random 16-byte salt
 * and constant-time comparison. Format: scrypt$N$r$p$saltHex$derivedKeyHex
 */
export async function hashPassword(plainPassword: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = (await scryptAsync(plainPassword, salt, SCRYPT_PARAMS.keylen)) as Buffer;
  return [
    'scrypt',
    SCRYPT_PARAMS.N,
    SCRYPT_PARAMS.r,
    SCRYPT_PARAMS.p,
    salt.toString('hex'),
    derived.toString('hex'),
  ].join('$');
}

export async function verifyPassword(plainPassword: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }
  const saltHex = parts[4];
  const keyHex = parts[5];
  if (!saltHex || !keyHex) return false;

  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(keyHex, 'hex');
  const actual = (await scryptAsync(plainPassword, salt, expected.length)) as Buffer;
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function generateOpaqueToken(prefix = 'tvns_'): string {
  return `${prefix}${crypto.randomBytes(32).toString('base64url')}`;
}

export function hashSecretToken(rawToken: string, pepper: string): string {
  return crypto.createHmac('sha256', pepper).update(rawToken).digest('hex');
}
