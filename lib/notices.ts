import {
  Data,
  Row,
  fmt,
  shift,
  inventory,
  known,
  register,
  sum,
  net,
  names,
} from "./farm";
import { Management, managementAlerts } from "./management";
import { metrics } from "./reports";
export type Notice = {
  id: string;
  text: string;
  page: string;
  date: string;
  level: "Urgent" | "Review" | "Info";
};
export function notices(
  d: Data,
  raw: Data,
  c: Row,
  history: Row[],
  day: string,
  m?: Management,
) {
  const out = new Map<string, Notice>();
  function add(
    text: string,
    page: string,
    level: Notice["level"] = "Review",
    date = "",
    ref = "",
  ) {
    const id = JSON.stringify([page, level, text, date, ref]);
    out.set(id, { id, text, page, level, date });
  }
  if (m) {
    for (const [text, page] of managementAlerts(m, raw))
      add(text, page, "Urgent");
    if (m.pendingPay)
      add(
        m.pendingPay + " payroll records awaiting approval or payment",
        "payroll",
      );
    if (m.bank?.count)
      add(
        m.bank.count + " uncleared bank items at " + fmt(m.bank.to),
        "bankReview",
      );
  }
  for (const r of [...d.sales, ...d.expenses])
    if (+r.pending > 0) {
      const overdue = r.due && r.due < day;
      const upcoming =
        r.vendor && r.due && r.due >= day && r.due <= shift(day, 7);
      add(
        [
          overdue ? "Overdue" : upcoming ? "Supplier due soon" : r.state,
          r.party || r.vendor || r.category,
          "₹" + r.pending,
          r.due ? "Due " + fmt(r.due) : fmt(r.date),
          r.reference || r.bill || r.id.slice(0, 8),
        ]
          .filter(Boolean)
          .join(" · "),
        "payments",
        overdue ? "Urgent" : upcoming ? "Review" : "Info",
        r.date,
        r.id,
      );
    }
  for (const r of inventory(d)) {
    if (+r.balance > 0 && r.expiry && r.expiry <= shift(day, 3))
      add(
        (r.expiry < day ? "Expired" : "Expiring soon") +
          " · " +
          r.item +
          " · " +
          fmt(r.expiry),
        "inventory",
        "Urgent",
        "",
        r.batch,
      );
    if (known(r.balance) && +r.balance <= +c.low)
      add(
        "Low inventory · " + r.item + " " + r.balance + " " + r.unit,
        "inventory",
        "Review",
        "",
        r.batch,
      );
  }
  if (+metrics(d).wasteRate > +c.high)
    add("Wastage exceeds " + c.high + "%", "wastage", "Urgent");
  const harvest = new Set(
    d.harvest.map((h) => JSON.stringify([h.date, h.batch])),
  );
  for (const r of d.sales)
    if (!r.returnOf && !harvest.has(JSON.stringify([r.date, r.batch])))
      add(
        "No harvest recorded · " + r.batch + " · " + fmt(r.date),
        "harvest",
        "Review",
        r.date,
      );
  for (const b of d.batches)
    if (
      b.expected >= day &&
      b.expected <= shift(day, 3) &&
      !b.actual &&
      !["Completed", "Cancelled"].includes(b.status)
    )
      add(
        "Harvest expected · " + b.name + " · " + fmt(b.expected),
        "batches",
        "Review",
        b.expected,
      );
  const cash = register(d).filter((r) => r.method === "Cash");
  if (+net(sum(cash, "debit"), sum(cash, "credit")) < 0)
    add(
      "Negative cash register balance · check opening cash and posted movements",
      "cash",
      "Urgent",
    );
  const locks = new Set(history.map((h) => h.lockKey));
  for (const k of ["sales", "expenses", "harvest"]) {
    if (locks.has(k + ":" + day)) continue;
    if (d[k].some((x) => x.date === day))
      add("Posted today · Not finalized · " + names[k], k, "Info", day);
    else if (d[k].length) add("No entries today · " + names[k], k, "Info", day);
  }
  const rank = { Urgent: 0, Review: 1, Info: 2 };
  return [...out.values()].sort((a, b) => rank[a.level] - rank[b.level]);
}
