import { Data, Row, dec, known, NA, net, check } from "./farm";
export const stockKey = (r: Row) =>
  JSON.stringify([r.batch || "", r.item, (r.unit || "kg").toLowerCase()]);
const incoming = ["Opening", "Received", "Adjustment +"];
type Lot = { qty: ReturnType<typeof dec>; expiry: string };
type Event = {
  r: Row;
  kind: string;
  qty: string;
  order: number;
  source: string;
};
export function movements(d: Data) {
  const sales = new Map(d.sales.map((s) => [s.id, s]));
  const events: Event[] = [];
  for (const r of d.harvest) {
    const weight = (f: string) =>
      r[f + "State"] === "Nil" || r[f] === "Nil" ? "0" : r[f];
    const qty = net(weight("gross"), weight("waste"));
    events.push({
      r,
      kind: "Harvest",
      qty,
      order: 1,
      source: "harvest:" + r.id,
    });
  }
  for (const r of d.sales)
    if (r.qty)
      events.push({
        r,
        kind: r.returnOf ? "Sales return" : "Sale",
        qty: dec(r.qty).negated().toString(),
        order: r.returnOf && sales.get(r.returnOf)?.date !== r.date ? 2 : 3,
        source: "sales:" + r.id,
      });
  for (const r of d.stock) {
    const add = incoming.includes(r.movement);
    events.push({
      r,
      kind: r.movement,
      qty: add ? r.qty : dec(r.qty).negated().toString(),
      order: add ? (r.movement === "Opening" ? 0 : 1) : 4,
      source: "stock:" + r.id,
    });
  }
  return events.sort(
    (a, b) =>
      a.r.date.localeCompare(b.r.date) ||
      a.order - b.order ||
      (a.r.returnOf || a.r.id || "").localeCompare(
        b.r.returnOf || b.r.id || "",
      ) ||
      Number(!!a.r.returnOf) - Number(!!b.r.returnOf) ||
      (a.r.id || "").localeCompare(b.r.id || ""),
  );
}
// Quantity is tracked by item, batch and unit. Cost follows the pool.
// For freshness only, consume earliest expiry first, with undated lots last.
export function valuation(d: Data) {
  const purchases = new Map(
    d.expenses.filter((e) => e.purchase).map((e) => [e.id, e]),
  );
  const rooms = new Map(d.batches.map((b) => [b.name, b.room]));
  const pools = new Map<string, Row>(),
    lots = new Map<string, Lot[]>(),
    rows: Row[] = [];
  const sold = new Map<
    string,
    { qty: string; cost: string; returned: string; credited: string }
  >();
  for (const { r, qty, kind, source } of movements(d)) {
    const key = stockKey(r),
      unit = r.unit || "kg",
      batch = r.batch || "",
      room = rooms.get(batch) || "";
    const pool: Row = pools.get(key) || {
      key,
      batch,
      item: r.item,
      room,
      unit,
      balance: "0",
      value: "0",
      received: "0",
      issued: "0",
      stockGroup: "",
    };
    const group = r.stockGroup || (!r.movement ? "Finished Goods" : "");
    if (group)
      pool.stockGroup =
        pool.stockGroup && pool.stockGroup !== group ? "Mixed" : group;
    const bill = r.movement ? purchases.get(r.id) : undefined;
    const queue = lots.get(key) || [];
    let cost = NA;
    const valid = known(qty) && known(pool.balance);
    const delta = known(qty) ? dec(qty) : dec(0),
      n = delta.abs();
    const closing = valid ? dec(pool.balance).plus(delta) : null;
    if (valid && delta.isZero()) cost = "0.00";
    else if (valid && delta.gt(0)) {
      if (bill) cost = dec(bill.amount).toFixed(2);
      else if (r.returnOf) {
        const orig = sold.get(r.returnOf);
        if (orig && known(orig.cost)) {
          orig.returned = dec(orig.returned).plus(n).toString();
          const total = dec(orig.cost)
            .times(orig.returned)
            .div(orig.qty)
            .toFixed(2);
          cost = dec(total).minus(orig.credited).toFixed(2);
          orig.credited = total;
        }
      } else if (known(r.unitCost)) cost = n.times(r.unitCost).toFixed(2);
      queue.push({ expiry: r.expiry || "", qty: n });
      queue.sort((a, b) =>
        (a.expiry || "9999").localeCompare(b.expiry || "9999"),
      );
    } else if (valid) {
      if (known(pool.value) && dec(pool.balance).gte(n))
        cost = dec(pool.value).times(n).div(pool.balance).toFixed(2);
      let left = n;
      while (queue.length && left.gt(0)) {
        const lot = queue[0];
        if (lot.qty.lte(left)) {
          left = left.minus(lot.qty);
          queue.shift();
        } else {
          lot.qty = lot.qty.minus(left);
          left = dec(0);
        }
      }
    }
    if (kind === "Sale")
      sold.set(r.id, { qty: r.qty, cost, returned: "0", credited: "0" });
    const field = delta.lt(0) ? "issued" : "received";
    pool[field] =
      known(qty) && known(pool[field])
        ? dec(pool[field]).plus(n).toString()
        : NA;
    pool.value = closing?.isZero()
      ? "0.00"
      : known(cost) && known(pool.value)
        ? dec(pool.value)
            .plus(delta.lt(0) ? dec(cost).negated() : cost)
            .toFixed(2)
        : NA;
    pool.balance = closing?.toString() || NA;
    pool.average =
      known(pool.value) && closing?.gt(0)
        ? dec(pool.value).div(closing).toFixed(4)
        : NA;
    pool.expiry = queue[0]?.expiry || "";
    lots.set(key, queue);
    pools.set(key, pool);
    rows.push({
      ...pool,
      id: r.id,
      kind:
        bill?.purchase === "Return"
          ? "Purchase return"
          : bill
            ? "Purchase"
            : kind,
      source,
      date: r.date,
      delta: qty,
      cost,
      reference: bill?.bill || r.reference || r.id?.slice(0, 8),
      reviewer: r.reviewer || "",
      useBatch: r.useBatch || "",
      reason: r.reason || "",
      department: r.department || "",
      notes: r.notes || "",
      stage: r.stage || "",
      credit:
        bill?.purchase === "Return" ? dec(bill.amount).abs().toFixed(2) : "",
    });
  }
  return { rows, pools: [...pools.values()] };
}
export function stockCheck(d: Data) {
  const balances = new Map<string, ReturnType<typeof dec>>();
  for (const { r, qty } of movements(d)) {
    if (!known(qty)) continue;
    const key = stockKey(r),
      balance = (balances.get(key) || dec(0)).plus(qty);
    check(
      balance.gte(0),
      "Insufficient verified stock for " +
        r.item +
        " " +
        (r.batch || "") +
        " on " +
        r.date +
        ". Record harvest or opening stock first.",
    );
    balances.set(key, balance);
  }
}
