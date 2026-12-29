import { NextRequest, NextResponse } from "next/server";
import { serverAuth } from "@/lib/auth/server";
import { authConfigured, siteUrl } from "@/lib/auth/config";
import { backendUrl } from "@/lib/server-config";
export const dynamic = "force-dynamic";
async function forward(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  if (!authConfigured())
    return NextResponse.json(
      { detail: "Authentication required" },
      { status: 401 },
    );
  if (
    !["GET", "HEAD"].includes(request.method) &&
    request.headers.get("origin") !== siteUrl()
  )
    return NextResponse.json(
      { detail: "Invalid request origin" },
      { status: 403 },
    );
  const client = await serverAuth();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user || user.is_anonymous)
    return NextResponse.json(
      { detail: "Authentication required" },
      { status: 401 },
    );
  const {
    data: { session },
  } = await client.auth.getSession();
  if (!session)
    return NextResponse.json(
      { detail: "Authentication required" },
      { status: 401 },
    );
  const { path } = await params;
  if (path.some((p) => !p || p === "." || p === ".." || /[\\/]/.test(p)))
    return NextResponse.json({ detail: "Invalid path" }, { status: 400 });
  const headers = new Headers({
    Authorization: `Bearer ${session.access_token}`,
  });
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("Content-Type", contentType);
  let body: ArrayBuffer | undefined;
  if (!["GET", "HEAD"].includes(request.method) && request.body) {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 6 * 1024 * 1024) {
        await reader.cancel();
        return NextResponse.json(
          { detail: "Upload too large" },
          { status: 413 },
        );
      }
      chunks.push(value);
    }
    const buffer = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      buffer.set(chunk, offset);
      offset += chunk.byteLength;
    }
    body = buffer.buffer;
  }
  try {
    const res = await fetch(
      `${backendUrl()}${path.join("/") === "openapi.json" ? "/openapi.json" : "/api/" + path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`,
      {
        method: request.method,
        headers,
        body,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(request.method === "GET" ? 25000 : 110000)]),
      },
    );
    const output = new Headers({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    for (const key of ["content-type", "content-disposition", "retry-after"])
      if (res.headers.has(key)) output.set(key, res.headers.get(key)!);
    return new NextResponse(res.body, { status: res.status, headers: output });
  } catch {
    return NextResponse.json(
      { detail: "The workspace service is starting or temporarily unavailable. Please try again shortly." },
      { status: 503, headers: { "Retry-After": "3", "Cache-Control": "private, no-store" } },
    );
  }
}
export { forward as GET, forward as POST, forward as PATCH, forward as DELETE };
