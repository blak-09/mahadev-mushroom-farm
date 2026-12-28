import { current, hash } from "../../../auth";
import { db } from "../../../lib/db";
import { farmHandlers } from "../../../lib/handlers";
import { monitor } from "../../../lib/monitor";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const handler = monitor("farm", farmHandlers(db, current, hash));
export { handler as GET, handler as POST };
