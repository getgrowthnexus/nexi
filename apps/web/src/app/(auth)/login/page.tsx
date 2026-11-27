"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { ErrorText, Field, SubmitButton } from "@/components/field";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const res = await authClient.signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    setBusy(false);
    if (res.error) return setError(res.error.message ?? "Sign-in failed");
    // With 2FA on, onTwoFactorRedirect sends the browser to /2fa.
    if (!(res.data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) router.push("/");
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <h1 className="text-xl font-semibold">Sign in to Nexi</h1>
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required />
      <ErrorText>{error}</ErrorText>
      <SubmitButton busy={busy}>Sign in</SubmitButton>
      <p className="text-xs opacity-60">
        First time?{" "}
        <a className="underline" href="/setup">
          Set up the owner account
        </a>
      </p>
    </form>
  );
}
