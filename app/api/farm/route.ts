import { current, hash } from "../../../auth";
import { db } from "../../../lib/db";
import { farmHandlers } from "../../../lib/handlers";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const handler = farmHandlers(db, current, hash);
export { handler as GET, handler as POST };
