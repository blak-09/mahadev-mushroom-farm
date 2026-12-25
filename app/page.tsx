import { current } from "../auth";
import { configured } from "../lib/security";
import Login from "./login";
import Workspace from "./workspace";
import LocalShell from "./local-shell";
import { headers } from "next/headers";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export default async function Home() {
  const unavailable = (
    <main className="loading">
      <img src="/logo.png" alt="Mahadev Mushroom Farm" />
      <h1>Mahadev Mushroom Farm</h1>
      <p>Farm access is unavailable. Contact your administrator.</p>
    </main>
  );
  if (process.env.FARM_FRONTEND_ONLY === "1") return <LocalShell />;
  if (!configured()) {
    if (
      process.env.NODE_ENV === "development" &&
      process.env.FARM_LOCAL_SHELL === "1" &&
      !process.env.VERCEL &&
      (await headers()).get("host") === "127.0.0.1:4175"
    )
      return <LocalShell />;
    return unavailable;
  }
  try {
    return (await current()) ? <Workspace /> : <Login />;
  } catch {
    return unavailable;
  }
}
