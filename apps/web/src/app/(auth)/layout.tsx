import { AgentAvatar } from "@/components/agent-avatar";
import { Wordmark } from "@/components/brand";

const ON_DUTY = ["manager", "whatsapp-client", "reply-writer", "guide", "coding", "youtube"] as const;

/** Sign-in pages: the team waiting at the desk on the left, the form on the right. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen bg-cream md:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden flex-col justify-between border-r border-line bg-paper p-12 md:flex">
        <Wordmark />
        <div className="max-w-md">
          <ul className="mb-8 flex gap-2" aria-label="The team">
            {ON_DUTY.map((id, i) => (
              <li key={id} className="nexi-clock-in" style={{ "--i": i } as React.CSSProperties}>
                <AgentAvatar id={id} size={40} />
              </li>
            ))}
          </ul>
          <p className="nexi-display text-[40px]">Your team worked through the night.</p>
          <p className="mt-4 text-[15px] leading-7 text-ink-soft">Sign in to see what each client asked for, what got built, and what is waiting for your decision.</p>
        </div>
      </section>
      <section className="flex items-center justify-center bg-cream p-6">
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
