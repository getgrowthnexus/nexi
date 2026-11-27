export type DayPhase = "dawn" | "day" | "dusk" | "night";

export function dayPhase(hour: number): DayPhase {
  if (hour >= 5 && hour < 8) return "dawn";
  if (hour >= 8 && hour < 17) return "day";
  if (hour >= 17 && hour < 20) return "dusk";
  return "night";
}

const PALETTE: Record<DayPhase, { skyTop: string; skyBottom: string; orb: string; far: string; mid: string; arch: string; near: string; ink: string; sub: string }> = {
  dawn: { skyTop: "#f6d9cc", skyBottom: "#faf6e2", orb: "#eba27f", far: "#efd2c4", mid: "#e6c3b2", arch: "#d9a48d", near: "#d9b39a", ink: "#33241f", sub: "#6b564e" },
  day: { skyTop: "#f3ecd0", skyBottom: "#fbf9e8", orb: "#f0c874", far: "#ece0c8", mid: "#e2d0b4", arch: "#d3b791", near: "#cdb08f", ink: "#33241f", sub: "#6b564e" },
  dusk: { skyTop: "#eebaa4", skyBottom: "#f8e2d6", orb: "#ba4c33", far: "#e4aa94", mid: "#d6917a", arch: "#b9684f", near: "#a9654f", ink: "#2b1d18", sub: "#5a4038" },
  night: { skyTop: "#241915", skyBottom: "#3a2722", orb: "#f5ede3", far: "#3f2d27", mid: "#4a3830", arch: "#5a4238", near: "#2f221d", ink: "#f5ede3", sub: "#c2ada2" },
};

/** Calm landscape for the Home header: sky, sun or moon, dunes and two arches from the Nexi mark. */
export function Scene({ phase, children }: { phase: DayPhase; children: React.ReactNode }) {
  const p = PALETTE[phase];
  const vars = Object.fromEntries(Object.entries(p).map(([k, v]) => ["--s-" + k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()), v]));
  // Dark mode shows the night sky whatever the hour (see .dark [data-scene] in globals.css).
  const night = phase === "night";
  const orbY = phase === "dusk" ? 150 : phase === "dawn" ? 140 : 78;
  return (
    <section
      className="relative isolate overflow-hidden rounded-band border border-line"
      data-scene
      style={{ ...vars, background: "linear-gradient(180deg, var(--s-sky-top), var(--s-sky-bottom))", color: "var(--s-ink)" } as React.CSSProperties}
    >
      <svg
        aria-hidden="true"
        focusable="false"
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full"
        viewBox="0 0 1200 220"
        preserveAspectRatio="xMaxYMax slice"
      >
        {[
          [640, 40], [720, 70], [810, 30], [905, 62], [980, 24], [1060, 54], [1140, 36], [760, 110], [1010, 96],
        ].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i % 3 ? 1.2 : 1.8} fill="#f5ede3" opacity={0.7} className={night ? "" : "nexi-night-only"} />
        ))}
        {/* sun or moon */}
        <circle cx="980" cy={orbY} r="38" fill="var(--s-orb)" opacity={night ? 0.95 : 0.9} />
        <circle cx="994" cy={orbY - 10} r="34" fill="var(--s-sky-top)" className={night ? "" : "nexi-night-only"} />
        {/* one slow cloud */}
        {!night && (
          <g className="nexi-cloud nexi-day-only" opacity="0.7">
            <path d="M760 70 q14 -22 38 -12 q12 -18 36 -6 q22 -4 26 16 q16 2 12 16 h-118 q-10 -8 6 -14 z" fill="#fffdf8" />
          </g>
        )}
        {/* far dunes */}
        <path d="M0 160 C180 120 320 150 480 132 C640 114 760 150 920 128 C1040 112 1120 126 1200 118 V220 H0 Z" fill="var(--s-far)" />
        {/* mid dunes */}
        <path d="M0 186 C160 160 300 184 460 170 C620 156 700 186 860 176 C1000 168 1100 182 1200 172 V220 H0 Z" fill="var(--s-mid)" />
        {/* arches from the Nexi mark, standing in the sand */}
        <g fill="var(--s-arch)">
          <path d="M1022 214 V146 a36 34 0 0 1 72 0 V214 h-17 V148 a19 18 0 0 0 -38 0 V214 Z" />
          <path d="M1106 214 V166 a27 25 0 0 1 54 0 V214 h-13 V168 a14 13 0 0 0 -28 0 V214 Z" opacity="0.8" />
        </g>
        {/* near dune */}
        <path d="M480 220 C620 196 760 204 900 196 C1020 190 1120 200 1200 194 V220 Z" fill="var(--s-near)" />
        {/* birds by day */}
        {(phase === "day" || phase === "dawn") && (
          <g stroke="var(--s-sub)" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.6" className="nexi-day-only">
            <path d="M700 56 q6 -6 12 0 q6 -6 12 0" />
            <path d="M738 44 q4 -4 8 0 q4 -4 8 0" />
          </g>
        )}
      </svg>
      <div className="relative" style={{ ["--scene-sub" as string]: "var(--s-sub)" }}>
        {children}
      </div>
    </section>
  );
}
