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
export function packs(a: Row[]) {
  const totals: Record<string, number> = {};
  function add(name: string, n: number) {
    totals[name] = (totals[name] || 0) + n;
  }
  for (const r of a) {
    const parts = (r.packing || "").split("+");
    if (known(r.boxes))
      add(
        /peti/i.test(parts[0])
          ? "Peti"
          : /plastic/i.test(parts[0])
            ? "Plastic"
            : "Boxes",
        Number(r.boxes),
      );
    else if (r.boxes && r.boxes !== "NA") {
      add("Mixed entries", 1);
      continue;
    }
    for (const part of parts.slice(known(r.boxes) ? 1 : 0)) {
      const match = part.trim().match(/^(\d+)\s*(plastic|peti|pb)\b/i);
      if (match)
        add(
          ({ plastic: "Plastic", peti: "Peti", pb: "PB" } as Row)[
            match[2].toLowerCase()
          ],
          +match[1],
        );
    }
  }
  return Object.entries(totals)
    .map(([x, n]) => x + " " + n)
    .join(" · ");
}
