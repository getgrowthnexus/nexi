"use client";
import { useEffect, useState } from "react";
import { LoaderCircle, Square, Volume2 } from "lucide-react";
import type { AgentId } from "@nexi/shared";
import { onPlaybackChange, SPEAK_ERROR_TEXT, SpeakFailed, speakLine, stopPlayback } from "@/lib/audio-player";

/** Play / stop one line in an agent's voice. */
export function SpeakButton(props: { id: string; agent: AgentId; text: string; speech?: string; label?: string; ariaLabel?: string; compact?: boolean }) {
  const [state, setState] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => onPlaybackChange(setState), []);
  const loading = state === `loading:${props.id}`;
  const playing = state === props.id;

  async function toggle() {
    setError(null);
    if (playing || loading) return stopPlayback();
    try {
      await speakLine(props.id, props.agent, props.text, props.speech);
    } catch (e) {
      setError(e instanceof SpeakFailed ? SPEAK_ERROR_TEXT[e.code] : SPEAK_ERROR_TEXT.voice_failed);
    }
  }

  const label = playing ? "Stop" : (props.label ?? "Listen");
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Stop" : props.ariaLabel}
        className={`inline-flex items-center gap-2 rounded-full border text-[12px] font-semibold transition-colors ${
          props.compact ? "h-7 w-7 justify-center" : "px-3 py-1"
        } ${playing ? "border-rust bg-rust text-on-rust" : "border-line bg-paper text-ink-soft hover:border-line-strong hover:text-ink"}`}
      >
        {loading ? (
          <LoaderCircle size={14} aria-hidden="true" className="animate-spin" />
        ) : playing ? (
          <Square size={12} aria-hidden="true" />
        ) : (
          <Volume2 size={14} aria-hidden="true" />
        )}
        {!props.compact && label}
      </button>
      {error && (
        <span role="status" className="text-[12px] text-rust-deep">
          {error}
        </span>
      )}
    </span>
  );
}
