"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { ErrorText, Field, SubmitButton } from "@/components/field";

export default function TwoFactorPage() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code")).trim();
    setBusy(true);
    setError(null);
    const res = await authClient.twoFactor.verifyTotp({ code, trustDevice: false });
    setBusy(false);
    if (res.error) return setError(res.error.message ?? "Wrong code");
    window.location.href = "/";
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <h1 className="text-xl font-semibold">Two-factor code</h1>
      <p className="text-sm opacity-70">Enter the 6-digit code from your authenticator app.</p>
      <Field label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required />
      <ErrorText>{error}</ErrorText>
      <SubmitButton busy={busy}>Verify</SubmitButton>
    </form>
  );
}
