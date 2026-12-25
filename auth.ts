import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { db } from "./lib/db";
import { activeActor, configured, origin } from "./lib/security";
import { authenticate } from "./lib/login";
export { hash } from "./lib/password";
export const { handlers, auth } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET,
  useSecureCookies: origin()?.protocol === "https:",
  session: { strategy: "jwt", maxAge: 28800 },
  logger: {
    error() {
      console.error("Sign-in or session error");
    },
  },
  providers: [
    Credentials({
      credentials: { name: {}, password: {} },
      async authorize(c) {
        if (!configured() || "setup" in c) return null;
        return authenticate(db, c);
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) token.version = (user as any).version;
      return token;
    },
    session({ session, token }) {
      session.user.id = token.sub!;
      Object.assign(session.user, { version: token.version });
      return session;
    },
    redirect({ url }) {
      const site = origin();
      if (!site) return "/";
      try {
        const target = new URL(url, site);
        return target.origin === site.origin ? target.href : site.href;
      } catch {
        return site.href;
      }
    },
  },
});
export async function current() {
  if (!configured()) return null;
  const s = await auth();
  if (!s?.user?.id) return null;
  const u = await db.user.findUnique({
    where: { id: s.user.id },
    select: { id: true, name: true, role: true, active: true, updatedAt: true },
  });
  return activeActor(s.user.id, (s.user as any).version, u);
}
