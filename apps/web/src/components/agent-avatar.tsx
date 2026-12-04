import { TEAM, type AgentId } from "@nexi/shared";

/** Three hairstyles, picked per agent so the team reads as different people. */
const HAIR = [
  // long, side-parted
  "M20 52 C14 30 26 14 40 14 C55 14 66 27 61 52 C59 60 58 66 60 72 L50 72 C52 62 52 52 50 44 C44 40 34 38 28 32 C27 44 27 58 30 72 L20 72 C22 64 22 58 20 52 Z",
  // high bun
  "M40 4 A8 8 0 1 1 40 20 A8 8 0 1 1 40 4 Z M22 42 C20 26 29 18 40 18 C52 18 60 26 58 42 C54 34 46 30 40 30 C33 30 26 34 22 42 Z",
  // bob
  "M18 48 C16 28 27 15 40 15 C54 15 64 28 62 48 C62 54 60 58 57 60 L55 46 C50 38 42 33 32 33 C28 36 26 41 25 46 L23 60 C20 58 18 54 18 48 Z",
];

export function AgentAvatar({ id, size = 40, ring }: { id: AgentId; size?: number; ring?: "online" | "idle" | "soon" }) {
  const index = TEAM.findIndex((a) => a.id === id);
  const agent = TEAM[index] ?? TEAM[0]!;
  const hair = HAIR[index % HAIR.length];
  const ringColor = ring === "online" ? "var(--rust)" : ring === "idle" ? "var(--line)" : "transparent";
  return (
    <span
      className="relative inline-block shrink-0 rounded-full"
      style={{ width: size, height: size, boxShadow: ring ? `0 0 0 2px var(--paper), 0 0 0 4px ${ringColor}` : undefined }}
    >
      <svg viewBox="0 0 80 80" width={size} height={size} role="img" aria-label={agent.name} className="rounded-full">
        <rect width="80" height="80" fill={agent.tone} />
        {/* shoulders */}
        <path d="M12 80 C14 64 26 58 40 58 C54 58 66 64 68 80 Z" fill="#fffdf8" opacity="0.92" />
        {/* neck */}
        <rect x="35" y="46" width="10" height="14" rx="5" fill="#f1d3c2" />
        {/* face */}
        <ellipse cx="40" cy="38" rx="14" ry="16" fill="#f6dccb" />
        {/* hair */}
        <path d={hair} fill="#33241f" />
        {/* eyes and smile */}
        <circle cx="34.5" cy="40" r="1.6" fill="#33241f" />
        <circle cx="45.5" cy="40" r="1.6" fill="#33241f" />
        <path d="M36 46.5 Q40 49.5 44 46.5" stroke="#ba4c33" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </svg>
    </span>
  );
}
