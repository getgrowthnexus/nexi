import { describe, expect, it } from "vitest";
import { allowedRequest } from "./same-origin";

const h = (o: Record<string, string>) => new Headers(o);

describe("allowedRequest (M4: no cross-site POSTs to the API)", () => {
  it("lets reads through without an Origin", () => {
    expect(allowedRequest("GET", "/api/voice/status", h({ host: "nexi.example.com" }))).toBe(true);
  });

  it("accepts a POST from the same host, also behind a proxy", () => {
    expect(allowedRequest("POST", "/api/settings", h({ host: "nexi.example.com", origin: "https://nexi.example.com" }))).toBe(true);
    expect(
      allowedRequest("POST", "/api/settings", h({ host: "nexi-web:3000", "x-forwarded-host": "nexi.example.com", origin: "https://nexi.example.com" })),
    ).toBe(true);
  });

  it("refuses a POST from another site or without an Origin", () => {
    expect(allowedRequest("POST", "/api/approvals/1", h({ host: "nexi.example.com", origin: "https://evil.example" }))).toBe(false);
    expect(allowedRequest("DELETE", "/api/push/subscribe", h({ host: "nexi.example.com" }))).toBe(false);
    expect(allowedRequest("POST", "/api/settings", h({ host: "nexi.example.com", origin: "null" }))).toBe(false);
  });

  it("leaves /api/auth to Better Auth's own origin check", () => {
    expect(allowedRequest("POST", "/api/auth/sign-in/email", h({ host: "nexi.example.com" }))).toBe(true);
  });

  it("lets the website's server post to the intake endpoint (the route checks its secret)", () => {
    expect(allowedRequest("POST", "/api/intake/order", h({ host: "nexi.example.com" }))).toBe(true);
    expect(allowedRequest("POST", "/api/intakes", h({ host: "nexi.example.com" }))).toBe(false);
  });
});
