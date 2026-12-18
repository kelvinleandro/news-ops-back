import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password.util.js';

describe('password.util', () => {
  it('hashes and verifies a valid password', async () => {
    const hash = await hashPassword('Editor123!');

    expect(hash).toContain(':');
    await expect(verifyPassword('Editor123!', hash)).resolves.toBe(true);
  });

  it('rejects an invalid password', async () => {
    const hash = await hashPassword('Editor123!');

    await expect(verifyPassword('WrongPassword!', hash)).resolves.toBe(false);
  });

  it('uses a random salt per hash', async () => {
    const hashA = await hashPassword('SamePassword123!');
    const hashB = await hashPassword('SamePassword123!');

    expect(hashA).not.toBe(hashB);
  });

  it('returns false safely when stored hash is missing or malformed', async () => {
    await expect(verifyPassword('any', null)).resolves.toBe(false);
    await expect(verifyPassword('any', undefined)).resolves.toBe(false);
    await expect(verifyPassword('any', 'not-a-valid-hash')).resolves.toBe(false);
  });
});
