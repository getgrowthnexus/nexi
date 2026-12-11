import { LoaderCircle } from "lucide-react";

export function Field(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...rest } = props;
  return (
    <label className="block space-y-2 text-[13px]">
      <span className="font-semibold text-ink">{label}</span>
      <input {...rest} className="w-full rounded-md border border-line bg-paper px-4 py-3 text-[14px] text-ink outline-none transition-[border-color,box-shadow] placeholder:text-ink-soft" />
    </label>
  );
}

export function SubmitButton({ children, busy }: { children: React.ReactNode; busy?: boolean }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="w-full rounded-md bg-rust px-4 py-3 text-[14px] font-semibold text-on-rust transition-colors hover:bg-rust-hover disabled:opacity-50"
    >
      <span className="inline-flex items-center justify-center gap-2">
        {busy && <LoaderCircle size={16} aria-hidden="true" className="animate-spin" />}
        {busy ? "Please wait…" : children}
      </span>
    </button>
  );
}

export function ErrorText({ children }: { children?: string | null }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-md border border-rust-deep/25 bg-blush px-4 py-3 text-[13px] font-semibold text-rust-deep">
      {children}
    </p>
  );
}
