import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

const DUMMY_SALT = '00000000000000000000000000000000';
const DUMMY_HASH = '0'.repeat(KEY_LENGTH * 2);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES).toString('hex');
  const derivedKey = (await scrypt(password, salt, KEY_LENGTH)) as Buffer;
  return `${salt}:${derivedKey.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  storedHash?: string | null,
): Promise<boolean> {
  if (!storedHash || !storedHash.includes(':')) {
    await scrypt(password, DUMMY_SALT, KEY_LENGTH);
    return false;
  }

  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex || expectedHex.length !== KEY_LENGTH * 2) {
    await scrypt(password, DUMMY_SALT, KEY_LENGTH);
    return false;
  }

  const derivedKey = (await scrypt(password, salt, KEY_LENGTH)) as Buffer;
  const expectedKey = Buffer.from(expectedHex, 'hex');

  if (derivedKey.length !== expectedKey.length) {
    const dummyBuffer = Buffer.from(DUMMY_HASH, 'hex');
    timingSafeEqual(derivedKey, dummyBuffer);
    return false;
  }

  return timingSafeEqual(derivedKey, expectedKey);
}
