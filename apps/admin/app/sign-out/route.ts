import { NextResponse } from "next/server";
import { requestLogger, serverClient, signOutHere } from "../../lib/auth/server";

// Sign out: POST only (a form button), so a link or an image elsewhere can't sign anyone out. Then
// the signed-out screen.

export async function POST(request: Request) {
  await signOutHere(await serverClient(), await requestLogger());
  // 303: the browser follows with a GET.
  return NextResponse.redirect(new URL("/signed-out", request.url), 303);
}
