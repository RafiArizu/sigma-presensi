import argon2 from 'argon2';

let dummyHashPromise: Promise<string> | null = null;

function getDummyArgon2Hash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = argon2.hash('sigma-dummy-timing-equalizer-password', {
      type: argon2.argon2id,
    });
  }
  return dummyHashPromise;
}

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
  });
}

export async function verifyPassword(
  hash: string,
  password: string,
): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

/**
 * Verifies a password while still running an Argon2id verification against a dummy hash
 * when the stored hash is absent, mitigating username/email timing side-channels.
 */
export async function verifyPasswordConstantTime(
  hash: string | null | undefined,
  password: string,
): Promise<boolean> {
  if (!hash) {
    const dummyHash = await getDummyArgon2Hash();
    await verifyPassword(dummyHash, password);
    return false;
  }
  return verifyPassword(hash, password);
}