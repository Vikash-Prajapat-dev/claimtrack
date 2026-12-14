import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { isDemoMode } from "@/lib/demo";
import { prisma } from "@/lib/prisma";
import { createRateLimiter } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation";
import { audit } from "@/server/audit";
import { passwordVersion, verifyPassword } from "@/server/password";

declare module "next-auth" {
  interface User {
    passwordVersion?: string;
  }
  interface Session {
    passwordVersion?: string;
  }
}

class RateLimited extends CredentialsSignin {
  code = "rate_limited";
}

// Five wrong passwords lock that phone number for 15 minutes.
const limiter = createRateLimiter(5, 15 * 60_000);

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  // Secure cookies need HTTPS. A hospital LAN is often plain HTTP, where the browser would drop them.
  useSecureCookies: process.env.APP_URL?.startsWith("https://") ?? false,
  // A shift-length session: desk PCs are often shared.
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { phone: {}, password: {} },
      // The limit lives here because /api/auth can be called without the login screen.
      async authorize(credentials) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;
        const { phone, password } = parsed.data;
        if (!isDemoMode() && limiter.isBlocked(phone)) throw new RateLimited();
        // Counted before the slow password check, so parallel guesses cannot slip past the limit.
        limiter.record(phone);

        const user = await prisma.user.findUnique({ where: { phone } });
        const valid = await verifyPassword(password, user?.passwordHash);
        if (!valid || !user?.active) {
          if (user) await audit({ actorUserId: null, action: "LOGIN_FAILED", entity: "User", entityId: user.id });
          return null;
        }

        limiter.reset(phone);
        await audit({ actorUserId: user.id, action: "LOGIN", entity: "User", entityId: user.id });
        return { id: user.id, name: user.name, passwordVersion: passwordVersion(user.passwordHash) };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) token.passwordVersion = user.passwordVersion;
      return token;
    },
    // Only identity goes in the session. Role and active are read from the database per request.
    session({ session, token }) {
      session.user.id = token.sub!;
      session.passwordVersion = token.passwordVersion as string | undefined;
      return session;
    },
  },
});
