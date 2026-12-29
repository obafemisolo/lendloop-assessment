const enc = new TextEncoder();
const hex = (b: Uint8Array) =>
  Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export async function signature(
  secret: string,
  payload: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(
    new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(payload))),
  );
}
export async function seal(
  secret: string,
  data: Record<string, unknown>,
  now = Date.now(),
) {
  if (secret.length < 32)
    throw Error("Automation secret must be at least 32 characters");
  const payload = JSON.stringify({ ...data, ts: now });
  return { payload, signature: await signature(secret, payload) };
}
export async function unseal(
  secret: string,
  envelope: unknown,
  now = Date.now(),
): Promise<Record<string, unknown>> {
  if (secret.length < 32 || !envelope || typeof envelope !== "object")
    throw Error("Unauthorized");
  const e = envelope as Record<string, unknown>;
  if (
    typeof e.payload !== "string" ||
    e.payload.length > 16384 ||
    typeof e.signature !== "string" ||
    !/^[a-f0-9]{64}$/.test(e.signature)
  )
    throw Error("Unauthorized");
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const bytes = Uint8Array.from(e.signature.match(/.{2}/g)!, (x) =>
    parseInt(x, 16),
  );
  if (!(await crypto.subtle.verify("HMAC", key, bytes, enc.encode(e.payload))))
    throw Error("Unauthorized");
  const body = JSON.parse(e.payload);
  if (
    !body ||
    typeof body !== "object" ||
    typeof body.ts !== "number" ||
    !Number.isFinite(body.ts) ||
    Math.abs(now - body.ts) > 300_000
  )
    throw Error("Unauthorized");
  return body;
}
