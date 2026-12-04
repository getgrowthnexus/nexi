"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, Pause, Play, Radio, SkipForward, X } from "lucide-react";
import { TEAM, type AgentId } from "@nexi/shared";
import { SPEAK_ERROR_TEXT, SpeakFailed, speakLine, stopPlayback } from "@/lib/audio-player";
import { AgentAvatar } from "./agent-avatar";

export type Meeting = { createdAt: string; segments: { agent: AgentId; text: string; speech?: string }[] };

const nameOf = (id: AgentId) => TEAM.find((a) => a.id === id)?.name ?? id;
/** Errors that make the rest of the meeting pointless to try. */
const FATAL = new Set(["no_key", "cap", "bad_key", "no_voices"]);

export function MeetingButton({ meeting }: { meeting: Meeting | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={!meeting}
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-[12px] font-medium text-ink hover:border-ink-soft disabled:opacity-60"
        title={meeting ? undefined : "Nexi prepares the meeting together with your next brief."}
      >
        <Radio size={14} aria-hidden="true" className="text-rust" />
        Start meeting
      </button>
      {open && meeting && <MeetingDialog meeting={meeting} onClose={() => setOpen(false)} />}
    </>
  );
}

function MeetingDialog({ meeting, onClose }: { meeting: Meeting; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0); // bumping this cancels the running playback loop
  const dialogRef = useRef<HTMLDivElement>(null);
  const speakers = Array.from(new Set(meeting.segments.map((s) => s.agent)));
  const current = meeting.segments[index];

  const playFrom = useCallback(
    async (start: number) => {
      const token = ++run.current;
      for (let i = start; i < meeting.segments.length; i++) {
        if (run.current !== token) return;
        setIndex(i);
        const s = meeting.segments[i]!;
        try {
          // Roman Urdu is spoken as written (owner preferred it over Urdu script, 2026-11-27).
          await speakLine(`meeting-${meeting.createdAt}-${i}`, s.agent, s.text);
        } catch (e) {
          if (e instanceof SpeakFailed && FATAL.has(e.code)) {
            setError(SPEAK_ERROR_TEXT[e.code]);
            setIndex(meeting.segments.length - 1);
            setDone(true);
            return;
          }
        }
      }
      if (run.current === token) setDone(true);
    },
    [meeting],
  );

  useEffect(() => {
    dialogRef.current?.focus();
    void playFrom(0);
    return () => {
      run.current++;
      stopPlayback();
    };
  }, [playFrom]);

  function close() {
    run.current++;
    stopPlayback();
    onClose();
  }

  function togglePause() {
    if (paused) {
      setPaused(false);
      void playFrom(index);
    } else {
      run.current++;
      stopPlayback();
      setPaused(true);
    }
  }

  function skip() {
    run.current++;
    stopPlayback();
    setPaused(false);
    if (index + 1 >= meeting.segments.length) setDone(true);
    else void playFrom(index + 1);
  }

  function askNexi() {
    close();
    requestAnimationFrame(() => document.getElementById("nexi-chat-input")?.focus());
  }

  const shown = meeting.segments.slice(0, done ? meeting.segments.length : index + 1);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4 backdrop-blur-sm" onClick={close}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="meeting-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && close()}
        className="nexi-pop w-full max-w-xl overflow-hidden rounded-band border border-line bg-paper shadow-pop outline-none"
      >
        <header className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
          <div>
            <h2 id="meeting-title" className="text-[17px] font-semibold tracking-[-0.02em]">
              Morning meeting
            </h2>
            <p className="text-[12px] text-ink-soft">{done ? "Meeting finished" : paused ? "Paused" : `${nameOf(current!.agent)} is speaking`}</p>
          </div>
          <button type="button" onClick={close} aria-label="End meeting" className="grid h-8 w-8 place-items-center rounded-full text-ink-soft hover:bg-sand hover:text-ink">
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <ul className="flex justify-center gap-6 bg-cream px-6 py-6" aria-label="Speakers">
          {speakers.map((id) => {
            const speaking = !done && !paused && current?.agent === id;
            return (
              <li key={id} className="flex flex-col items-center gap-2">
                <span className={`rounded-full transition-transform duration-300 ${speaking ? "nexi-speaking scale-110" : "opacity-70"}`}>
                  <AgentAvatar id={id} size={56} />
                </span>
                <span className={`text-[12px] font-semibold ${speaking ? "text-rust" : "text-ink-soft"}`}>{nameOf(id)}</span>
              </li>
            );
          })}
        </ul>

        <ol className="max-h-72 space-y-3 overflow-y-auto px-6 py-4" aria-live="polite">
          {shown.map((s, i) => (
            <li key={i} className={`nexi-pop flex items-start gap-3 ${i === index && !done ? "" : "opacity-80"}`}>
              <AgentAvatar id={s.agent} size={28} />
              <p className="text-[14px] leading-6">
                <span className="mr-2 font-semibold">{nameOf(s.agent)}</span>
                {s.text}
              </p>
            </li>
          ))}
        </ol>

        {error && <p className="mx-6 mb-4 rounded-md bg-blush px-3 py-2 text-[13px] font-semibold text-rust-deep">{error}</p>}

        <footer className="flex items-center gap-2 border-t border-line px-6 py-4">
          {!done ? (
            <>
              <button
                type="button"
                onClick={togglePause}
                className="inline-flex items-center gap-2 rounded-md border border-line bg-cream px-3 py-2 text-[13px] font-semibold hover:border-ink-soft"
              >
                {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
                {paused ? "Resume" : "Pause"}
              </button>
              <button type="button" onClick={skip} className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-[13px] font-semibold text-ink-soft hover:bg-sand hover:text-ink">
                <SkipForward size={15} aria-hidden="true" />
                Skip
              </button>
            </>
          ) : (
            <p className="text-[13px] text-ink-soft">Anything to ask?</p>
          )}
          <button
            type="button"
            onClick={askNexi}
            className="ml-auto inline-flex items-center gap-2 rounded-md bg-rust px-4 py-2 text-[13px] font-semibold text-on-rust hover:bg-rust-hover"
          >
            <MessageCircle size={15} aria-hidden="true" />
            Ask Nexi
          </button>
        </footer>
      </div>
    </div>
  );
}
