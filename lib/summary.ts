import { Row, group, sum, dec, known, NA } from "./farm";
export function salesSummary(a: Row[]) {
  const ranks = (x: string) =>
    group(a, x)
      .map(([name, items]) => ({ name, total: sum(items, "amount") }))
      .sort((x, y) => dec(y.total).cmp(x.total));
  const days = ranks("date");
  return {
    best: days[0],
    low: days.at(-1),
    party: ranks("party")[0],
    batch: ranks("batch")[0],
  };
}
export function packingCounts(rows: Row[]) {
  const counts = new Map<string, number>();
  const add = (key: string, n: number) =>
    counts.set(key, (counts.get(key) || 0) + n);
  for (const r of rows) {
    const parts = (r.packing || "").split("+").map((s) => s.trim());
    const boxes = (r.boxes || "").trim();
    const mixed = boxes.match(/^(\d+)\s*\+\s*(\d+)\s*P$/i);
    if (mixed) {
      add("Boxes", +mixed[1]);
      add("Plastic", +mixed[2]);
      continue;
    }
    let first = 0;
    if (/^\d+$/.test(boxes)) {
      add(
        /^plastic\b/i.test(parts[0])
          ? "Plastic"
          : /^pb\b/i.test(parts[0])
            ? "PB"
            : "Boxes",
        +boxes,
      );
      first = 1;
    } else if (boxes && !/^NA$/i.test(boxes)) {
      const counted = boxes.match(/^(\d+)\s*(plastic|peti|pb|p)\b/i);
      if (!counted) {
        add("Unresolved", 1);
        continue;
      }
      add(
        /^peti$/i.test(counted[2])
          ? "Boxes"
          : /^pb$/i.test(counted[2])
            ? "PB"
            : "Plastic",
        +counted[1],
      );
      continue;
    }
    for (const part of parts.slice(first)) {
      const m = part.match(/^(\d+)\s*(plastic|peti|pb)\b/i);
      if (m)
        add(
          /^peti$/i.test(m[2])
            ? "Boxes"
            : /^pb$/i.test(m[2])
              ? "PB"
              : "Plastic",
          +m[1],
        );
      else if (part) add("Unresolved", 1);
    }
  }
  return counts;
}
export function packs(rows: Row[]) {
  return [...packingCounts(rows)].map(([x, n]) => x + " " + n).join(" · ");
}
export function packTotal(rows: Row[]) {
  const a = packingCounts(rows);
  return [
    a.has("Boxes") ? String(a.get("Boxes")) : "",
    a.has("Plastic") ? a.get("Plastic") + "P" : "",
    a.has("PB") ? a.get("PB") + " PB" : "",
    a.has("Unresolved") ? "?" : "",
  ]
    .filter(Boolean)
    .join(" + ");
}
