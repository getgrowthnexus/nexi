import { CircleAlert, Clock3, Eye, MonitorPlay, MessageSquareReply, UserPlus, Users } from "lucide-react";
import type { StudioChannel, YouTubeState } from "@/lib/studio-data";

const n = (v: number) => new Intl.NumberFormat("en", { notation: v >= 10_000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(v);

const RESULT: Record<string, { text: string; bad?: boolean }> = {
  connected: { text: "YouTube is connected. Numbers and comments come in within 30 minutes." },
  cancelled: { text: "Google sign-in was cancelled. Nothing was saved.", bad: true },
  expired: { text: "That sign-in link expired. Press Connect YouTube again.", bad: true },
  nochannel: { text: "That Google account has no YouTube channel. Sign in with the account that owns the channel.", bad: true },
  failed: { text: "Google did not accept the sign-in. Try again; if it keeps failing, check the Google app's redirect URI.", bad: true },
};

/** "Connect YouTube" and what happened after Google sent the owner back. */
export function YouTubeConnect({ yt, result }: { yt: YouTubeState; result: string | null }) {
  const r = result ? RESULT[result] : undefined;
  return (
    <div className="relative flex items-center">
      <a
        href="/api/youtube/connect"
        className={`inline-flex items-center gap-2 h-8 rounded-md px-3 text-[13px] font-semibold ${yt.connected ? "bg-sand hover:bg-line" : "bg-rust text-on-rust hover:bg-rust-hover"}`}
      >
        <MonitorPlay size={15} aria-hidden="true" />
        {yt.connected ? "Reconnect YouTube" : "Connect YouTube"}
      </a>
      {r && (
        <p role="status" className={`nexi-pop absolute right-0 top-full z-30 mt-2 w-72 rounded-md bg-paper px-3 py-2 text-[12px] shadow-pop ${r.bad ? "text-rust-deep" : "text-ok"}`}>
          {r.text}
        </p>
      )}
    </div>
  );
}

/** Shown when the server has no Google app yet: the owner's one-time setup, in plain steps. */
export function YouTubeSetup({ redirectUri }: { redirectUri: string }) {
  return (
    <section aria-label="Set up YouTube" className="rounded-lg bg-paper p-4 shadow-[0_0_0_1px_var(--line)]">
      <h2 className="flex items-center gap-2 text-[14px] font-semibold">
        <MonitorPlay size={16} aria-hidden="true" />
        One-time setup before YouTube can connect
      </h2>
      <ol className="mt-3 list-decimal space-y-2 pl-4 text-[12px] leading-5 text-ink-soft">
        <li>Open console.cloud.google.com, create a project called Nexi.</li>
        <li>APIs and services, Library: enable “YouTube Data API v3” and “YouTube Analytics API”.</li>
        <li>OAuth consent screen: External, app name Nexi, add your own Gmail as a test user.</li>
        <li>
          Credentials, Create, OAuth client ID, Web application. Authorised redirect URI: <code className="break-all rounded-sm bg-sand px-1 text-[11px] text-ink">{redirectUri}</code>
        </li>
        <li>Give Claude the Client ID and Client secret; they go only into the server’s private settings file.</li>
      </ol>
    </section>
  );
}

/** The channel's numbers from YouTube, and any sync problem. */
export function ChannelNumbers({ channel, yt }: { channel: StudioChannel; yt: YouTubeState }) {
  const s = channel.stats;
  const errors = yt.syncErrors.filter((e) => e.startsWith(`${channel.name}:`));
  if (!channel.ytChannelId) return null;
  const tiles = s
    ? [
        { icon: Users, label: "subscribers", value: n(s.subscribers) },
        { icon: Eye, label: "views, last 28 days", value: s.period ? n(s.period.views) : "–" },
        { icon: Clock3, label: "hours watched, 28 days", value: s.period ? n(Math.round(s.period.minutesWatched / 60)) : "–" },
        { icon: UserPlus, label: "new subscribers, 28 days", value: s.period ? `+${n(s.period.subscribersGained - s.period.subscribersLost)}` : "–" },
      ]
    : [];
  return (
    <section aria-label="Channel numbers" data-testid="channel-numbers" className="space-y-4">
      {errors.map((e) => (
        <p key={e} role="alert" className="flex items-start gap-2 rounded-md bg-blush px-3 py-2 text-[13px] text-rust-deep">
          <CircleAlert size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
          {e.slice(channel.name.length + 2)}
        </p>
      ))}
      {!s ? (
        <p className="px-1 text-[13px] text-ink-soft">Linked to YouTube. The first numbers arrive within 30 minutes.</p>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-2">
            {tiles.map((t) => (
              <li key={t.label} className="rounded-md bg-paper px-3 py-3 shadow-[0_0_0_1px_var(--line)]">
                <t.icon size={14} aria-hidden="true" className="text-ink-soft" />
                <span className="mt-2 block min-w-0">
                  <span className="block truncate text-[20px] font-semibold tracking-[-0.03em] tabular-nums">{t.value}</span>
                  <span className="block truncate text-[11px] text-ink-soft">{t.label}</span>
                </span>
              </li>
            ))}
          </ul>
          {s.recent.length > 0 && (
            <ul aria-label="Latest videos" className="divide-y divide-line rounded-md bg-paper shadow-[0_0_0_1px_var(--line)]">
              {s.recent.map((v) => (
                <li key={v.id} className="px-3 py-2">
                  <a href={`https://youtu.be/${v.id}`} target="_blank" rel="noreferrer" className="block truncate text-[13px] font-medium hover:underline">
                    {v.title}
                  </a>
                  <span className="block text-[11px] tabular-nums text-ink-soft">
                    {n(v.views)} views · {n(v.comments)} comments
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {yt.repliesWaiting > 0 && (
        <p className="flex items-center gap-2 px-1 text-[13px]">
          <MessageSquareReply size={15} aria-hidden="true" />
          {yt.repliesWaiting} comment {yt.repliesWaiting === 1 ? "reply waits" : "replies wait"} for you on Home.
        </p>
      )}
    </section>
  );
}
