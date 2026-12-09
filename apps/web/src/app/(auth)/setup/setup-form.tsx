"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { ErrorText, Field, SubmitButton } from "@/components/field";

/** One-time owner sign-up. Sign-up signs the owner in, so the dashboard opens right after. */
export function SetupForm({ codeRequired }: { codeRequired: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function createAccount(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password"));
    if (password !== String(f.get("confirm"))) return setError("Passwords do not match.");
    setBusy(true);
    setError(null);
    const res = await authClient.signUp.email(
      { name: String(f.get("name")), email: String(f.get("email")), password },
      codeRequired ? { headers: { "x-nexi-setup-token": String(f.get("setupCode") ?? "").trim() } } : undefined,
    );
    setBusy(false);
    if (res.error) return setError(res.error.message ?? "Sign-up failed");
    window.location.href = "/";
  }

  return (
    <form onSubmit={createAccount} className="space-y-4">
      <h1 className="text-[24px] font-bold tracking-[-0.02em]">Create the owner account</h1>
      <Field label="Name" name="name" required />
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field label="Password (12+ characters)" name="password" type="password" minLength={12} autoComplete="new-password" required />
      <Field label="Confirm password" name="confirm" type="password" minLength={12} autoComplete="new-password" required />
      {codeRequired && <Field label="Setup code" name="setupCode" autoComplete="off" required />}
      <ErrorText>{error}</ErrorText>
      <SubmitButton busy={busy}>Create account</SubmitButton>
    </form>
  );
}
