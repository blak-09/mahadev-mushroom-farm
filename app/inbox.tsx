import { useMemo, useState, useEffect, useRef } from "react";
import { enrich, today } from "../lib/farm";
import { Notice, notices } from "../lib/notices";
import { useFarm } from "./context";

// Never persist the notice text, balances, names or record IDs in browser storage.
async function fingerprint(id: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(id),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export function useInbox(state: any, to: string) {
  const date = today(),
    raw = state?.data;
  const [read, setRead] = useState(new Set<string>()),
    [past, remember] = useState<Notice[]>([]),
    [failures, setFailures] = useState<Notice[]>([]);
  const d = useMemo(() => (raw ? enrich(raw, to) : null), [raw, to]);
  const active = useMemo(
    () =>
      raw
        ? notices(
            enrich(raw, date),
            raw,
            state.config,
            state.history,
            date,
            state.management,
          )
        : [],
    [raw, date, state?.config, state?.history, state?.management],
  );
  const list = useMemo(() => [...failures, ...active], [failures, active]);
  const scope = state?.user?.id;
  const generation = useRef(0);
  const [temporary, setTemporary] = useState(false);
  useEffect(() => {
    generation.current++;
    setRead(new Set());
    remember([]);
    setFailures([]);
  }, [scope]);
  useEffect(() => {
    if (!scope || !raw) return;
    const ticket = generation.current;
    let cancelled = false;
    async function restore() {
      const stored = sessionStorage.getItem("farm-read:" + scope);
      if (!stored) return;
      const ids = new Set<string>(JSON.parse(stored));
      const keys = await Promise.all(
        list.map((n) => fingerprint(scope + n.id)),
      );
      if (!cancelled && ticket === generation.current)
        setRead(
          (old) =>
            new Set([
              ...old,
              ...list.filter((_, i) => ids.has(keys[i])).map((n) => n.id),
            ]),
        );
    }
    restore().catch(() => setTemporary(true));
    return () => {
      cancelled = true;
    };
  }, [scope, list, raw]);
  function mark(next: Set<string>) {
    setRead(next);
    const ticket = ++generation.current;
    Promise.all([...next].slice(-2000).map((id) => fingerprint(scope + id)))
      .then((keys) => {
        if (ticket === generation.current)
          sessionStorage.setItem("farm-read:" + scope, JSON.stringify(keys));
      })
      .catch(() => setTemporary(true));
  }
  useEffect(() => {
    remember((old) =>
      [...new Map([...list, ...old].map((n) => [n.id, n])).values()].slice(
        0,
        200,
      ),
    );
  }, [list]);
  function failed(page: string, message: string) {
    const n: Notice = {
      id: crypto.randomUUID(),
      text:
        (/duplicate|repeated/i.test(message)
          ? "Duplicate rejected"
          : "Save failed") +
        " · " +
        new Date().toLocaleTimeString("en-IN") +
        " · " +
        page,
      page,
      date: "",
      level: "Urgent",
    };
    setFailures((old) => [n, ...old].slice(0, 20));
  }
  return {
    d,
    list,
    past,
    read,
    mark,
    failed,
    temporary,
    dismiss: (id: string) =>
      setFailures((old) => old.filter((n) => n.id !== id)),
    failures,
    unread: list.filter((n) => !read.has(n.id)).length,
  };
}
export function Inbox({ box }: { box: ReturnType<typeof useInbox> }) {
  const { go, setDay } = useFarm();
  const [mode, setMode] = useState("Active"),
    [level, filter] = useState("");
  const { list, past, read, mark, unread } = box;
  const items = (mode === "History" ? past : list).filter(
    (n) =>
      (!level || n.level === level) && (mode !== "Unread" || !read.has(n.id)),
  );
  const toggle = (id: string, seen: boolean) => {
    const next = new Set(read);
    if (seen) next.add(id);
    else next.delete(id);
    mark(next);
  };
  return (
    <section className="panel">
      <div className="heading">
        <h3>{unread} unread</h3>
        <div className="actions">
          <select
            aria-label="Notification status"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            {["Active", "Unread", "History"].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <select
            aria-label="Severity"
            value={level}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All priorities</option>
            <option>Urgent</option>
            <option>Review</option>
            <option>Info</option>
          </select>
          <button
            disabled={!items.length}
            onClick={() => mark(new Set([...read, ...items.map((n) => n.id)]))}
          >
            Mark shown as read
          </button>
        </div>
      </div>
      <small>
        {box.temporary
          ? "Read status resets on reload."
          : "Read status stays in this tab for up to 2,000 notices."}{" "}
        History shows the latest 200 notices since loading.
      </small>
      {!items.length && <p>No matching notifications.</p>}
      {items.map((n) => (
        <div className="actions list" key={n.id}>
          <button
            onClick={() => {
              toggle(n.id, true);
              if (n.date) setDay(n.date);
              go(n.page);
            }}
          >
            <b>{n.level}</b> · {n.text}
          </button>
          <button onClick={() => toggle(n.id, !read.has(n.id))}>
            {read.has(n.id) ? "Mark unread" : "Mark read"}
          </button>
          {box.failures.includes(n) && (
            <button onClick={() => box.dismiss(n.id)}>Dismiss</button>
          )}
        </div>
      ))}
    </section>
  );
}
