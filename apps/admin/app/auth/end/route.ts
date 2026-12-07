import { redirect } from "next/navigation";
import { requestLogger, serverClient, signOutHere } from "../../../lib/auth/server";
import { evaluateForTotp } from "../../../lib/auth/staff";

// Signs out someone the guard found isn't active staff (no profile, a brand user, or switched off),
// then shows them the sentence that says why. A page can't clear cookies, so the guard sends them
// here. The state is checked again first: this link signs no one out who is still active staff, so
// a page elsewhere can't use it to sign staff out.

export async function GET() {
  const supabase = await serverClient();
  const log = await requestLogger();
  const result = await evaluateForTotp(supabase, log);
  if (result.kind === "not_staff" || result.kind === "inactive") {
    await signOutHere(supabase, log);
    redirect(`/signed-out?reason=${result.kind}`);
  }
  if (result.kind === "error") redirect("/went-wrong");
  if (result.kind === "signed_out") redirect("/signed-out");
  redirect("/");
}
