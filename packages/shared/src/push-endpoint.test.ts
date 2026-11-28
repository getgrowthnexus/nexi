import { describe, expect, it } from "vitest";
import { isPushServiceEndpoint } from "./push-endpoint";

describe("isPushServiceEndpoint (M9)", () => {
  it("accepts the browser push services", () => {
    for (const u of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/QAbc",
      "https://wns2-par02p.notify.windows.com/w/?token=abc",
    ]) expect(isPushServiceEndpoint(u), u).toBe(true);
  });

  it("refuses anything else: other hosts, http, internal addresses, look-alikes", () => {
    for (const u of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://evil.example/fcm.googleapis.com",
      "https://fcm.googleapis.com.evil.example/x",
      "https://notgooglefcm.googleapis.com.example/x",
      "https://127.0.0.1/x",
      "https://localhost/x",
      "https://169.254.169.254/latest/meta-data",
      "https://fcm.googleapis.com:8443/fcm/send/abc",
      "https://user@fcm.googleapis.com/x",
      "not-a-url",
    ]) expect(isPushServiceEndpoint(u), u).toBe(false);
  });
});
