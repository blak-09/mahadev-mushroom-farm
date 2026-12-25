import { current } from "../auth";
import { configured } from "../lib/security";
import Login from "./login";
import Workspace from "./workspace";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export default async function Home() {
  if (!configured())
    return (
      <main className="loading">
        Farm access is unavailable. Contact your administrator.
      </main>
    );
  return (await current()) ? <Workspace /> : <Login />;
}
