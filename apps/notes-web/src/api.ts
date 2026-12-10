import type { Kdf, KeyBundle } from "./crypto/client";

export type Me = {
  user: { id: string; email: string; email_verified: boolean };
  plan: { id: string; name: string; storage_limit_bytes: number; storage_used_bytes: number };
  kdf: Kdf;
  keys: { wrapped_account_key: string; public_key: string; wrapped_private_key: string };
};

/** An error code from the API, e.g. `invalid_credentials`, `email_taken`, `rate_limited`. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
  }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError("network", 0);
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(data.error ?? "server_error", res.status);
  return data;
}

export const api = {
  /** The signed-in account, or null when there is no session. */
  async me(): Promise<Me | null> {
    try {
      return await call<Me>("/api/me");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }
  },
  prelogin: (email: string) => call<Kdf>("/api/auth/prelogin", { email }),
  login: (email: string, authKey: string) => call<Me>("/api/auth/login", { email, auth_key: authKey }),
  signup: (email: string, authKey: string, kdf: Kdf, keys: KeyBundle) =>
    call<Me>("/api/auth/signup", { email, auth_key: authKey, kdf, keys }),
  logout: () => call<{ ok: true }>("/api/auth/logout", {}),
  verifyEmail: (token: string) => call<{ ok: true }>("/api/auth/verify-email", { token }),
  resendVerification: () => call<{ ok: true }>("/api/auth/resend-verification", {}),
};

const MESSAGES: Record<string, string> = {
  invalid_credentials: "Wrong email or password.",
  invalid_email: "That email doesn't look right.",
  email_taken: "There's already an account with that email. Log in instead.",
  rate_limited: "Too many tries. Wait a few minutes and try again.",
  invalid_token: "This link has expired or was already used.",
  unauthorized: "You need to log in first.",
  network: "Couldn't reach the server. Check your connection.",
};

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return MESSAGES[e.code] ?? "Something went wrong. Try again.";
  return "Something went wrong. Try again.";
}
