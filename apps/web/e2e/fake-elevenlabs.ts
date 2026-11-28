import { createServer, type Server } from "node:http";

/** Stand-in for api.elevenlabs.io during E2E, so tests never spend real credits. */
export const FAKE_ELEVENLABS_PORT = 3199;
export const FAKE_ELEVENLABS_KEY = "test-elevenlabs-key";

export function startFakeElevenLabs(): Promise<Server> {
  let ttsCalls = 0;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname === "/__calls") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ tts: ttsCalls }));
      return;
    }
    // Fake GitHub / Vercel / Netlify "who am I" for connected accounts: tokens starting "good-" are valid.
    const provider = { "/github/user": "login", "/vercel/v2/user": "vercel", "/netlify/api/v1/user": "netlify" }[url.pathname];
    if (provider) {
      const auth = String(req.headers.authorization ?? "");
      if (!/^(Bearer|token) good-/.test(auth)) {
        res.writeHead(401, { "content-type": "application/json" }).end("{}");
        return;
      }
      const body =
        provider === "login" ? { login: "nexi-tester" } : provider === "vercel" ? { user: { username: "vercel-tester" } } : { full_name: "Netlify Tester", slug: "netlify-tester" };
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
      return;
    }
    if (req.headers["xi-api-key"] !== FAKE_ELEVENLABS_KEY) {
      res.writeHead(401).end("{}");
      return;
    }
    if (url.pathname === "/v2/voices") {
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({
          voices: [
            { voice_id: "voice-a", name: "Soft Aleena", labels: { gender: "female", accent: "pakistani" }, preview_url: null },
            { voice_id: "voice-b", name: "Calm Rida", labels: { gender: "female", accent: "indian" }, preview_url: null },
          ],
        }),
      );
      return;
    }
    if (req.method === "POST" && url.pathname.startsWith("/v1/text-to-speech/")) {
      ttsCalls++;
      req.resume();
      req.on("end", () => res.writeHead(200, { "content-type": "audio/mpeg" }).end(Buffer.from([0xff, 0xfb, 0x90, 0x00])));
      return;
    }
    res.writeHead(404).end();
  });
  return new Promise((resolve) => server.listen(FAKE_ELEVENLABS_PORT, "127.0.0.1", () => resolve(server)));
}
