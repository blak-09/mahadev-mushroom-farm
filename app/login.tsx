"use client";
import { Button } from "./button";
import { signIn } from "next-auth/react";
import { useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  UserRound,
  ShieldCheck,
  MapPin,
} from "lucide-react";
export default function Login() {
  const [error, set] = useState(""),
    [busy, wait] = useState(false),
    [show, toggle] = useState(false);
  return (
    <main className="login">
      <section className="art">
        <div className="farmmark">
          <img src="/logo.png" alt="Mahadev Mushroom Farm" />
          <h1>
            Mahadev
            <br />
            <em>Mushroom Farm</em>
          </h1>
          <p>
            <MapPin size={15} /> Jamshedpur, Jharkhand
          </p>
        </div>
        <img className="valley" src="/farm.svg" alt="" />
      </section>
      <section className="access">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            set("");
            const f = new FormData(e.currentTarget);
            wait(true);
            try {
              const r = await signIn("credentials", {
                name: String(f.get("name") ?? "").trim(),
                password: String(f.get("password") ?? ""),
                redirect: false,
              });
              if (r?.ok && !r.error) location.reload();
              else if (r?.error === "CredentialsSignin")
                set("Check your username and password or try again in a minute.");
              else set("Sign-in service unavailable. Please try again shortly.");
            } catch {
              set("Could not connect. Check the server.");
            } finally {
              wait(false);
            }
          }}
        >
          <img className="mobileLogo" src="/logo.png" alt="Mahadev" />
          <div className="eyebrow">
            <i /> FARM MANAGEMENT
          </div>
          <h2>Welcome back</h2>
          <p>Sign in to your farm workspace.</p>
          <label>
            Username
            <div className="inputIcon">
              <UserRound />
              <input
                required
                name="name"
                placeholder="Enter your username"
                autoComplete="username"
                maxLength={60}
              />
            </div>
          </label>
          <label>
            Password
            <div className="inputIcon">
              <LockKeyhole />
              <input
                type={show ? "text" : "password"}
                name="password"
                required
                minLength={12}
                maxLength={128}
                placeholder="Enter your password"
                autoComplete="current-password"
              />
              <button
                type="button"
                aria-label={show ? "Hide password" : "Show password"}
                onClick={() => toggle(!show)}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </label>
          {error && <p role="alert" className="error">{error}</p>}
          <Button disabled={busy}>
            {busy ? "Connecting…" : "Sign in"} <ArrowRight />
          </Button>
          <small>
            <ShieldCheck /> Private workspace · Authorized staff only
          </small>
        </form>
      </section>
    </main>
  );
}
