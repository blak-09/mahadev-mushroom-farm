import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { db } from "./lib/db";
import { activeActor, configured, origin } from "./lib/security";
import { authenticate } from "./lib/login";
import { profileOf } from "./lib/profiles";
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
        const actor = await authenticate(db, c);
        if (actor)
          await db.auditLog.create({
            data: {
              userId: actor.id,
              action: "login",
              target: "Farm workspace",
            },
          });
        return actor;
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
  const sessionUser=s.user;
  return db.$transaction(
    async (t) => {
      const u = await t.user.findUnique({
        where: { id: sessionUser.id },
        select: {
          id: true,
          name: true,
          role: true,
          active: true,
          updatedAt: true,
        },
      });
      const actor = activeActor(sessionUser.id, (sessionUser as any).version, u);
      if (!actor) return null;
      const record = await t.settings.findUnique({
        where: { id: "access:" + actor.id },
      });
      return { ...actor, profile: profileOf(actor.role, record?.value) };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
