import { describe, expect, it } from "vitest";
import { createTestDb } from "@nexi/db/testing";
import { createAuth } from "./auth";

const owner = { name: "Owner", email: "owner@example.com", password: "correct-horse-battery-1" };

describe("single-user auth", () => {
  it("allows the first sign-up", async () => {
    const auth = createAuth(await createTestDb());
    const res = await auth.api.signUpEmail({ body: owner });
    expect(res.user.email).toBe(owner.email);
  });

  it("rejects sign-up when a user already exists", async () => {
    const auth = createAuth(await createTestDb());
    await auth.api.signUpEmail({ body: owner });
    await expect(
      auth.api.signUpEmail({ body: { ...owner, email: "intruder@example.com" } }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });
});
