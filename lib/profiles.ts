import type { Data, Row } from "./farm";
export const profiles = [
  "Administrator",
  "Owner",
  "Accountant",
  "Production Manager",
  "Sales Staff",
  "Viewer",
] as const;
export type Profile = (typeof profiles)[number];
export function baseRole(p: Profile) {
  if (p === "Owner") return "Administrator";
  if (p === "Production Manager" || p === "Sales Staff") return "Viewer";
  return p;
}
export function profileOf(role: string, stored?: unknown): Profile {
  const value = stored === undefined ? role : stored;
  if (
    !profiles.includes(value as Profile) ||
    baseRole(value as Profile) !== role
  )
    throw Error("Invalid access profile");
  return value as Profile;
}
export const restrictedProfile = (p?: Profile) =>
  p === "Production Manager" || p === "Sales Staff";
export function entryFields(p: Profile): Record<string, string> {
  if (p === "Sales Staff")
    return {
      sales:
        "date party batch stage item packing boxes qty rate status initial method due reference",
      customers: "name address phone email",
      payments: "date invoice reference amount method",
    };
  if (p === "Production Manager")
    return {
      harvest: "date batch stage item gross waste expiry",
      stock: "date item batch movement qty unit stockGroup reason useBatch",
      rooms: "name capacity status",
      batches: "name room date item expected stage target status bags",
      flush: "batch stage date end status",
    };
  return {};
}
export function permittedEntry(p: Profile, k: string, row: Row) {
  const spec = entryFields(p);
  if (
    !Object.hasOwn(spec, k) ||
    !row ||
    typeof row !== "object" ||
    Array.isArray(row)
  )
    return false;
  const allowed = new Set(["id", ...spec[k].split(" ")]);
  return (
    Object.keys(row).every((key) => allowed.has(key)) &&
    (k !== "stock" || ["Used", "Wastage"].includes(row.movement)) &&
    (!row.method || ["Cash", "Bank Transfer", "UPI"].includes(row.method))
  );
}
export function entryData(p: Profile, d: Data) {
  const spec = entryFields(p);
  if (p === "Sales Staff") spec.batches = "name item";
  const result: Data = {};
  for (const [k, keys] of Object.entries(spec)) {
    const fields = ["id", ...keys.split(" ")];
    if (k === "sales") fields.push("amount", "pending");
    if (k === "harvest") fields.push("net");
    result[k] = d[k]
      .filter((row) => k !== "payments" || row.direction === "In")
      .map((row) =>
        Object.fromEntries(fields.map((key) => [key, row[key] || ""])),
      );
  }
  return result;
}
