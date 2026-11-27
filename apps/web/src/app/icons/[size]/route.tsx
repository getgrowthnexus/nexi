import { ImageResponse } from "next/og";

/** PNG app icons for phones (192 and 512), drawn from the Nexi arch mark. */
export async function GET(_req: Request, ctx: { params: Promise<{ size: string }> }) {
  const size = Number((await ctx.params).size) === 512 ? 512 : 192;
  const mark = size * 0.62;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#faf9e4" }}>
        <svg width={mark} height={mark} viewBox="0 0 100 100">
          <path fill="#33241f" d="M14,82 V46 A36,32 0 0 1 39.6,15.37 L42.9,32.37 A17,15 0 0 0 33,46 V82 A4,4 0 0 1 29,86 H18 A4,4 0 0 1 14,82 Z" />
          <path fill="#33241f" d="M86,82 V46 A36,32 0 0 0 60.4,15.37 L57.1,32.37 A17,15 0 0 1 67,46 V82 A4,4 0 0 0 71,86 H82 A4,4 0 0 0 86,82 Z" />
          <path fill="#ba4c33" d="M42,14.8 A36,32 0 0 1 58,14.8 L55,31.67 A17,15 0 0 0 45,31.67 Z" />
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}
