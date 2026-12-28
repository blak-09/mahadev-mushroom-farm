// Keep logs independent of request paths, cookies, account names, bodies and errors.
export function monitor<T extends Request>(
  route: "farm" | "auth", handle: (req: T) => Promise<Response>,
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
      if (status >= 500) console.error(event);
      else if (status >= 400 || event.slow) console.warn(event);
      else console.info(event);
    }
  };
}
