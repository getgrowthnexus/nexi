import { AgentAvatar } from "@/components/agent-avatar";
import { NexiMark, Wordmark } from "@/components/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen md:grid-cols-[1fr_1.1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-ink p-10 text-cream md:flex">
        <span className="text-cream">
          <Wordmark />
        </span>
        <NexiMark size={420} className="pointer-events-none absolute -bottom-24 -right-24 text-cream opacity-[0.06]" />
        <div className="relative max-w-sm">
          <div className="mb-6 flex -space-x-2">
            {(["manager", "whatsapp-client", "reply-writer", "guide"] as const).map((id) => (
              <span key={id} className="rounded-full ring-2 ring-ink">
                <AgentAvatar id={id} size={44} />
              </span>
            ))}
          </div>
          <p className="text-[30px] font-extrabold leading-[1.1] tracking-[-0.045em]">Nexi and her team keep your clients, code and channels moving.</p>
          <p className="mt-3 text-[15px] text-cream/70">You make the decisions. They handle the rest.</p>
        </div>
      </section>
      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6">
          <span className="md:hidden">
            <Wordmark />
          </span>
          {children}
        </div>
      </section>
    </main>
  );
}
