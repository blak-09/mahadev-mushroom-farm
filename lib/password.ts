import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
export function hash(password: string, salt = randomBytes(16).toString("hex")) {
  return (
    salt +
    ":" +
    scryptSync(password, salt, 64, { N: 32768, maxmem: 67108864 }).toString(
      "hex",
    )
  );
}
export function verifyPassword(password: string, stored?: string) {
  const valid = !!stored && /^[0-9a-f]{32}:[0-9a-f]{128}$/.test(stored);
  const candidate = hash(
    password,
    valid ? stored!.slice(0, 32) : "0".repeat(32),
  );
  return valid && timingSafeEqual(Buffer.from(candidate), Buffer.from(stored!));
}
