/**
 * Key handling for a prefill account. Runs inside a Web Worker (see
 * crypto.worker.ts) so Argon2 never blocks typing and the unlocked account key
 * never exists on the main thread.
 *
 *   password ──Argon2id(salt)──▶ master key ──KDF──▶ auth key   (sent to the server)
 *                                               └──▶ wrap key   (never leaves the browser)
 *
 *   account key (random)  = encrypts everything of the user's
 *     wrapped by the wrap key      → lets the password unlock it
 *     wrapped by the recovery key  → lets the recovery key unlock it
 *   keypair: public key is stored in the clear, private key wrapped by the account key
 */
import sodium from "libsodium-wrappers-sumo";

export type Kdf = { salt: string; opslimit: number; memlimit_kib: number };

export type KeyBundle = {
  wrapped_account_key: string;
  recovery_wrapped_account_key: string;
  public_key: string;
  wrapped_private_key: string;
};

export type NewAccount = { authKey: string; kdf: Kdf; keys: KeyBundle; recoveryKey: string };

/** Interactive-plus Argon2id: ~64 MiB, 3 passes. Stored per account so it can be raised later. */
const DEFAULT_OPS = 3;
const DEFAULT_MEM_KIB = 65_536;

const AUTH_CONTEXT = "pfauth01";
const WRAP_CONTEXT = "pfwrap01";

const b64 = () => sodium.base64_variants.URLSAFE_NO_PADDING;
const enc = (bytes: Uint8Array) => sodium.to_base64(bytes, b64());
const dec = (text: string) => sodium.from_base64(text, b64());

/** Authenticated encryption with the purpose bound in, so a blob can't be swapped for another kind. */
function seal(key: Uint8Array, purpose: string, plaintext: Uint8Array): Uint8Array {
  const nonce = sodium.randombytes_buf(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const ct = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(plaintext, purpose, null, nonce, key);
  const out = new Uint8Array(nonce.length + ct.length);
  out.set(nonce);
  out.set(ct, nonce.length);
  return out;
}

function open(key: Uint8Array, purpose: string, blob: Uint8Array): Uint8Array | null {
  const n = sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;
  if (blob.length < n + sodium.crypto_aead_xchacha20poly1305_ietf_ABYTES) return null;
  try {
    return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, blob.subarray(n), purpose, blob.subarray(0, n), key);
  } catch {
    return null;
  }
}

function derive(password: string, kdf: Kdf): { authKey: Uint8Array; wrapKey: Uint8Array } {
  // NFKC so the same password typed on another device or keyboard derives the same key.
  const master = sodium.crypto_pwhash(
    32,
    password.normalize("NFKC"),
    dec(kdf.salt),
    kdf.opslimit,
    kdf.memlimit_kib * 1024,
    sodium.crypto_pwhash_ALG_ARGON2ID13,
  );
  const authKey = sodium.crypto_kdf_derive_from_key(32, 1, AUTH_CONTEXT, master);
  const wrapKey = sodium.crypto_kdf_derive_from_key(32, 2, WRAP_CONTEXT, master);
  sodium.memzero(master);
  return { authKey, wrapKey };
}

// Crockford base32: no I, L, O, U, so a recovery key survives being read aloud or copied by hand.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function encodeRecoveryKey(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out.match(/.{1,4}/g)!.join("-");
}

export function decodeRecoveryKey(text: string): Uint8Array | null {
  const clean = text.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (clean.length !== 52) return null;
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of clean) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return null;
    value = (value << 5) | v;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return out.length === 32 ? new Uint8Array(out) : null;
}

export class Vault {
  #accountKey: Uint8Array | null = null;
  #wrapKey: Uint8Array | null = null;

  async ready() {
    await sodium.ready;
  }

  /** Make every key for a new account. The account key stays here, so signing up leaves you unlocked. */
  async createAccount(password: string): Promise<NewAccount> {
    await sodium.ready;
    const kdf: Kdf = {
      salt: enc(sodium.randombytes_buf(sodium.crypto_pwhash_SALTBYTES)),
      opslimit: DEFAULT_OPS,
      memlimit_kib: DEFAULT_MEM_KIB,
    };
    const { authKey, wrapKey } = derive(password, kdf);
    const accountKey = sodium.randombytes_buf(32);
    const recoveryKey = sodium.randombytes_buf(32);
    const pair = sodium.crypto_box_keypair();

    const keys: KeyBundle = {
      wrapped_account_key: enc(seal(wrapKey, "account-key", accountKey)),
      recovery_wrapped_account_key: enc(seal(recoveryKey, "account-key", accountKey)),
      public_key: enc(pair.publicKey),
      wrapped_private_key: enc(seal(accountKey, "private-key", pair.privateKey)),
    };
    const shown = encodeRecoveryKey(recoveryKey);
    sodium.memzero(wrapKey);
    sodium.memzero(recoveryKey);
    sodium.memzero(pair.privateKey);
    this.#accountKey = accountKey;
    return { authKey: enc(authKey), kdf, keys, recoveryKey: shown };
  }

  /** First half of signing in: derive keys from the password, return the auth key to send. */
  async deriveLogin(password: string, kdf: Kdf): Promise<string> {
    await sodium.ready;
    const { authKey, wrapKey } = derive(password, kdf);
    if (this.#wrapKey) sodium.memzero(this.#wrapKey);
    this.#wrapKey = wrapKey;
    return enc(authKey);
  }

  /** Second half: open the account key with the password-derived key. False means a wrong password. */
  async unlock(wrappedAccountKey: string): Promise<boolean> {
    if (!this.#wrapKey) return false;
    const key = open(this.#wrapKey, "account-key", dec(wrappedAccountKey));
    sodium.memzero(this.#wrapKey);
    this.#wrapKey = null;
    if (!key) return false;
    this.#accountKey = key;
    return true;
  }

  /** Forget everything. */
  lock() {
    if (this.#accountKey) sodium.memzero(this.#accountKey);
    if (this.#wrapKey) sodium.memzero(this.#wrapKey);
    this.#accountKey = null;
    this.#wrapKey = null;
  }

  isUnlocked() {
    return this.#accountKey !== null;
  }
}
