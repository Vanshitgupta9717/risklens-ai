import { backendUrl } from "@/lib/server-config";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const response = await fetch(`${backendUrl()}/healthz`, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error("Backend unavailable");
    return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ status: "unavailable" }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
