const encoder = new TextEncoder();

function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64ToBytes(value: string): Uint8Array {
  const pad = value.length % 4 === 0 ? "" : "=".repeat(4 - (value.length % 4));
  const bin = atob(value.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return new Uint8Array(sig);
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function sealSession(userId: string, secret: string, expUnix: number): Promise<string> {
  const body = `${userId}.${expUnix}`;
  const sig = bytesToB64(await hmac(secret, body));
  return `${bytesToB64(encoder.encode(body))}.${sig}`;
}

export async function openSession(token: string, secret: string, nowUnix: number): Promise<string | null> {
  const [bodyB64, sigB64] = token.split(".");
  if (!bodyB64 || !sigB64) return null;
  let body = "";
  try {
    body = new TextDecoder().decode(b64ToBytes(bodyB64));
  } catch {
    return null;
  }
  const expected = await hmac(secret, body);
  let actual: Uint8Array;
  try {
    actual = b64ToBytes(sigB64);
  } catch {
    return null;
  }
  if (!timingSafeEqual(actual, expected)) return null;
  const split = body.lastIndexOf(".");
  if (split < 0) return null;
  const userId = body.slice(0, split);
  const exp = Number(body.slice(split + 1));
  if (!userId || !Number.isFinite(exp) || exp < nowUnix) return null;
  return userId;
}
