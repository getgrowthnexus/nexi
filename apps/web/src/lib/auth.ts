import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { account, getDb, session, twoFactor as twoFactorTable, user, verification, type Db } from "@nexi/db";

/** Builds the auth instance. Nexi is single-user: sign-up works only while the user table is empty. */
export function createAuth(db: Db) {
  return betterAuth({
    appName: "Nexi",
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification, twoFactor: twoFactorTable },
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
    plugins: [twoFactor({ issuer: "Nexi" }), nextCookies()],
  });
}

let instance: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  instance ??= createAuth(getDb());
  return instance;
}
