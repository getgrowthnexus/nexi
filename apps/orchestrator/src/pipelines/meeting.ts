import type { Db } from "@nexi/db";
import { z } from "zod";
import type { runAgent as RunAgent } from "../agents/run-agent";
import { buildBriefInput, nexiTone, setSetting } from "./brief";

/** Agents who can speak in Phase 1 meetings. */
const SPEAKERS = ["manager", "whatsapp-client", "reply-writer", "guide"] as const;

export const MeetingScript = z
  .object({
    segments: z
      .array(
        z.object({
          agent: z.enum(SPEAKERS),
          /** What the owner reads on screen (Roman Urdu). */
          text: z.string().min(1).max(600),
          /** Optional spoken form in Urdu script, for better pronunciation. */
          speech: z.string().min(1).max(600).optional(),
        }),
      )
      .min(1)
      .max(12),
  })
  .refine((s) => s.segments[0]?.agent === "manager", { message: "Nexi opens the meeting" });
export type MeetingScript = z.infer<typeof MeetingScript>;

/** Nexi writes a short spoken stand-up from the same activity as the brief; stored in settings.latestMeeting. */
export async function runMeeting(deps: { db: Db; runAgent: typeof RunAgent }, since: Date, tz: string) {
  const activity = await buildBriefInput(deps.db, since, tz);
  const input = [
    `Tone: ${await nexiTone(deps.db)}`,
    "",
    "Write a short spoken morning meeting for the owner, as a script of segments.",
    "- You (Nexi, agent \"manager\") open and close it. Zen (\"whatsapp-client\") reports client messages, Dona (\"reply-writer\") reports the replies she drafted, Betsy (\"guide\") adds one helpful explanation only if something needs explaining.",
    "- Each segment is 1-3 short spoken sentences in Roman Urdu, feminine grammar for the speaker. Do not fill `speech`: the Roman Urdu text is spoken as written.",
    "- Skip any agent with nothing to report. Keep the whole meeting under one minute of speech.",
    "- End by saying what needs the owner's decision.",
    "",
    activity.text,
  ].join("\n");
  const { data } = await deps.runAgent({ agent: "manager", account: "general", input, outputSchema: MeetingScript }, { db: deps.db });
  const meeting = { segments: data!.segments, createdAt: new Date().toISOString() };
  await setSetting(deps.db, "latestMeeting", meeting);
  return meeting;
}
