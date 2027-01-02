type Sample = {
  at: number;
  ms: number;
  status: number;
  slow: boolean;
  route: "farm" | "auth";
};
const recent: Sample[] = [];
const windowMs = 15 * 60 * 1000;
const limit = 500;
export function summarize(samples: Sample[], now: number) {
  const rows = samples
    .filter((s) => s.at <= now && now - s.at < windowMs)
    .slice(-limit);
  const durations = rows.map((s) => s.ms).sort((a, b) => a - b);
  return {
    count: rows.length,
    p95: durations[Math.ceil(durations.length * 0.95) - 1] ?? null,
    denied: rows.filter((s) => [401, 403].includes(s.status)).length,
    conflicts: rows.filter((s) => s.status === 409).length,
    failures: rows.filter((s) => s.status >= 500).length,
    slow: rows.filter((s) => s.slow).length,
  };
}
export function snapshot(now = Date.now()) {
  return {
    at: now,
    limit,
    minutes: windowMs / 60000,
    ...summarize(recent, now),
    timeline: Array.from({ length: 15 }, (_, i) => {
      const end = now - (14 - i) * 60000;
      return {
        end,
        ...summarize(
          recent.filter((s) => s.at > end - 60000 && s.at <= end),
          end,
        ),
      };
    }),
  };
}
// Keep logs independent of request paths, cookies, account names, bodies and errors.
export function monitor<T extends Request>(
  route: "farm" | "auth",
  handle: (req: T) => Promise<Response>,
) {
  return async (req: T) => {
    const start = performance.now();
    let status = 500;
    try {
      const response = await handle(req);
      status = response.status;
      return response;
    } finally {
      const ms = Math.round(performance.now() - start);
      const event = { route, status, ms, slow: ms >= 2000 };
      recent.push({ ...event, at: Date.now() });
      if (recent.length > limit) recent.shift();
      if (status >= 500) console.error(event);
      else if (status >= 400 || event.slow) console.warn(event);
      else console.info(event);
    }
  };
}
