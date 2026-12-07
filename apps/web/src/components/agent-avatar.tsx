import { TEAM, type AgentId } from "@nexi/shared";

/** An agent's colour as a CSS value (her monogram, her live dot, the stripe on her work). */
export function agentColor(id: AgentId): string {
  return (TEAM.find((a) => a.id === id) ?? TEAM[0]!).tone;
}

/**
 * Monogram: the agent's initial on a tint of her colour. Nexi, the team lead, is the only solid one.
 * `ring` marks presence: online = a ring in her colour, idle = a hairline.
 */
export function AgentAvatar({ id, size = 40, ring }: { id: AgentId; size?: number; ring?: "online" | "idle" | "soon" }) {
  const agent = TEAM.find((a) => a.id === id) ?? TEAM[0]!;
  const lead = agent.id === "manager";
  const ringColor = ring === "online" ? agent.tone : ring === "idle" ? "var(--line-strong)" : "transparent";
  return (
    <span
      role="img"
      aria-label={agent.name}
      className={`relative inline-grid shrink-0 select-none place-items-center rounded-full font-semibold leading-none ${lead ? "nexi-orb" : ""}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.42),
        letterSpacing: "-0.02em",
        background: lead ? undefined : `color-mix(in oklab, ${agent.tone} 18%, var(--paper))`,
        color: lead ? "var(--on-rust)" : agent.tone,
        boxShadow: ring ? `0 0 0 2px var(--cream), 0 0 0 3.5px ${ringColor}` : lead ? undefined : `inset 0 0 0 1px color-mix(in oklab, ${agent.tone} 28%, transparent)`,
      }}
    >
      {agent.name[0]}
    </span>
  );
}
