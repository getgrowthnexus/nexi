"use client";
import { useState } from "react";
import QRCode from "qrcode";
import { authClient } from "@/lib/auth-client";
import { ErrorText, Field, SubmitButton } from "@/components/field";

type Step = "account" | "enable" | "verify";

export function SetupForm({ codeRequired }: { codeRequired: boolean }) {
  const { data: session, isPending } = authClient.useSession();
  const [step, setStep] = useState<Step | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (isPending) return <p className="text-sm opacity-70">Loading…</p>;
  const current: Step = step ?? (session ? "enable" : "account");

  /** Starts TOTP setup. Returns false (and shows the error) when the password is not accepted. */
  async function startTotp(password: string): Promise<boolean> {
    const res = await authClient.twoFactor.enable({ password });
    if (res.error || !res.data || res.data.method !== "totp") {
      setError(res.error?.message === "Invalid password" ? "That password is not correct." : (res.error?.message ?? "Could not turn on 2FA."));
      return false;
    }
    setQr(await QRCode.toDataURL(res.data.totpURI));
    setSecret(new URL(res.data.totpURI).searchParams.get("secret"));
    setBackupCodes(res.data.backupCodes);
    setStep("verify");
    return true;
  }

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
    if (res.error) {
      setBusy(false);
      return setError(res.error.message ?? "Sign-up failed");
    }
    // Use the password just typed: no second prompt, so no chance to mistype it.
    if (!(await startTotp(password))) setStep("enable");
    setBusy(false);
  }

  async function enable2fa(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    await startTotp(String(new FormData(e.currentTarget).get("password")));
    setBusy(false);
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
        <Field label="Confirm password" name="confirm" type="password" minLength={12} autoComplete="new-password" required />
        {codeRequired && <Field label="Setup code" name="setupCode" autoComplete="off" required />}
        <ErrorText>{error}</ErrorText>
        <SubmitButton busy={busy}>Create account</SubmitButton>
      </form>
    );

  if (current === "enable")
    return (
      <form onSubmit={enable2fa} className="space-y-4">
        <h1 className="text-xl font-semibold">Turn on two-factor login</h1>
        <p className="text-sm opacity-70">2FA is required. Enter the password you chose when creating this account.</p>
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
