import { NextRequest, NextResponse } from "next/server";
import { serverAuth } from "@/lib/auth/server";
import { authConfigured, safeNext, siteUrl } from "@/lib/auth/config";
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next = safeNext(request.nextUrl.searchParams.get("next"));
  if (code && !request.nextUrl.searchParams.has("error") && authConfigured()) {
    try {
      const client = await serverAuth();
      const { error } = await client.auth.exchangeCodeForSession(code);
      if (!error)
        return NextResponse.redirect(new URL(next, siteUrl()), {
          headers: { "Cache-Control": "no-store" },
        });
    } catch {
      /* Display the same safe error for expired codes and provider outages. */
    }
  }
  return NextResponse.redirect(new URL("/login?error=callback", siteUrl()), {
    headers: { "Cache-Control": "no-store" },
  });
}
