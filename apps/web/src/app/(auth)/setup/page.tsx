"use client";
import { useState } from "react";
import QRCode from "qrcode";
import { authClient } from "@/lib/auth-client";
import { ErrorText, Field, SubmitButton } from "@/components/field";

type Step = "account" | "enable" | "verify";

export default function SetupPage() {
  const { data: session, isPending } = authClient.useSession();
  const [step, setStep] = useState<Step | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (isPending) return <p className="text-sm opacity-70">Loading…</p>;
  const current: Step = step ?? (session ? "enable" : "account");

  async function createAccount(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const res = await authClient.signUp.email({
      name: String(f.get("name")),
      email: String(f.get("email")),
      password: String(f.get("password")),
    });
    setBusy(false);
    if (res.error) return setError(res.error.message ?? "Sign-up failed");
    setStep("enable");
  }

  async function enable2fa(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password"));
    setBusy(true);
    setError(null);
    const res = await authClient.twoFactor.enable({ password });
    setBusy(false);
    if (res.error || !res.data || res.data.method !== "totp")
      return setError(res.error?.message ?? "Could not enable 2FA");
    setQr(await QRCode.toDataURL(res.data.totpURI));
    setSecret(new URL(res.data.totpURI).searchParams.get("secret"));
    setBackupCodes(res.data.backupCodes);
    setStep("verify");
  }

  async function verify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code")).trim();
    setBusy(true);
    setError(null);
    const res = await authClient.twoFactor.verifyTotp({ code });
    setBusy(false);
    if (res.error) return setError(res.error.message ?? "Wrong code");
    window.location.href = "/";
  }

  if (current === "account")
    return (
      <form onSubmit={createAccount} className="space-y-4">
        <h1 className="text-xl font-semibold">Create the owner account</h1>
        <Field label="Name" name="name" required />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field
          label="Password (12+ characters)"
          name="password"
          type="password"
          minLength={12}
          autoComplete="new-password"
          required
        />
        <ErrorText>{error}</ErrorText>
        <SubmitButton busy={busy}>Create account</SubmitButton>
      </form>
    );

  if (current === "enable")
    return (
      <form onSubmit={enable2fa} className="space-y-4">
        <h1 className="text-xl font-semibold">Turn on two-factor login</h1>
        <p className="text-sm opacity-70">2FA is required. Confirm your password to continue.</p>
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <ErrorText>{error}</ErrorText>
        <SubmitButton busy={busy}>Continue</SubmitButton>
      </form>
    );

  return (
    <form onSubmit={verify} className="space-y-4">
      <h1 className="text-xl font-semibold">Scan this code</h1>
      {qr && <img src={qr} alt="Authenticator QR code" className="mx-auto h-48 w-48 rounded bg-white p-2" />}
      {secret && (
        <p className="text-xs opacity-70">
          Can&apos;t scan? Enter this key: <code data-testid="totp-secret">{secret}</code>
        </p>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer">Backup codes (save these)</summary>
        <ul data-testid="backup-codes" className="mt-2 grid grid-cols-2 gap-1 font-mono text-xs">
          {backupCodes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </details>
      <Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required />
      <ErrorText>{error}</ErrorText>
      <SubmitButton busy={busy}>Finish setup</SubmitButton>
    </form>
  );
}
