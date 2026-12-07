import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { SetupForm } from "./setup-form";

/** The setup code is only asked for when the server has one (NEXI_SETUP_TOKEN, set on the VPS). */
export default async function SetupPage() {
  await connection(); // read the env at request time, not at build time (the Docker build has no secrets)
  if (await getSession()) redirect("/"); // already signed in
  return <SetupForm codeRequired={Boolean(process.env.NEXI_SETUP_TOKEN)} />;
}

// Reads the setup code setting on each request (blocking is fine for a one-time form).
export const instant = false;
