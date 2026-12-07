import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { account, getDb, session, user, verification, type Db } from "@nexi/db";

/** Builds the auth instance. Nexi is single-user: sign-up works only while the user table is empty. */
export function createAuth(db: Db) {
  return betterAuth({
    appName: "Nexi",
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification },
    }),
    emailAndPassword: { enabled: true, minPasswordLength: 12 },
    databaseHooks: {
      user: {
        create: {
          before: async (data) => {
            const existing = await db.$count(user);
            if (existing > 0) throw new APIError("FORBIDDEN", { message: "Sign-up is closed" });
            return { data };
          },
        },
      },
    },
    // Email and password only: the owner removed 2FA (2026-12-07). The two_factor table stays, unused.
    plugins: [nextCookies()],
  });
}

let instance: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  instance ??= createAuth(getDb());
  return instance;
}
