import { handlers } from "../../../../auth";
import { configured, trusted } from "../../../../lib/security";
import type { NextRequest } from "next/server";
import { monitor } from "../../../../lib/monitor";
export const runtime = "nodejs";
async function handle(req: NextRequest) {
  if (!configured()) return new Response(null, { status: 503 });
  if (!trusted(req)) return new Response(null, { status: 403 });
  if (req.method === "POST") {
    const length = Number(req.headers.get("content-length"));
    if (!Number.isSafeInteger(length) || length <= 0 || length > 16384)
      return new Response(null, { status: 413 });
    if (
      !req.headers
        .get("content-type")
        ?.startsWith("application/x-www-form-urlencoded")
    )
      return new Response(null, { status: 415 });
  }
  return req.method === "GET" ? handlers.GET(req) : handlers.POST(req);
}
const monitored = monitor("auth", handle);
export { monitored as GET, monitored as POST };
