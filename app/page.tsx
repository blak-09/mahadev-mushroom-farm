import { current } from "../auth";
import { db } from "../lib/db";
import { configured, netlifyHost, origin } from "../lib/security";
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
  if (!configured()) {
    if (
      process.env.NODE_ENV === "development" &&
      process.env.FARM_LOCAL_SHELL === "1" &&
      !netlifyHost() &&
      !process.env.VERCEL &&
      !process.env.VERCEL_ENV &&
      (await headers()).get("host") === "127.0.0.1:4175"
    )
      return <LocalShell />;
    return unavailable;
  }
  try {
    if (netlifyHost() && (await headers()).get("host") !== origin()?.host)
      return unavailable;
    if (await current()) return <Workspace />;
    // Do not offer a sign-in form until the offline bootstrap has succeeded.
    const ready = await db.user.findFirst({
      where: { active: true, role: "Administrator" },
      select: { id: true },
    });
    return ready ? <Login /> : unavailable;
  } catch {
    return unavailable;
  }
}
