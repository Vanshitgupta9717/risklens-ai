import { afterEach, expect, it, vi } from "vitest";
import { GET as health } from "@/app/healthz/route";
import { GET as ready } from "@/app/readyz/route";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("reports liveness without calling backend or auth providers", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect((await health().json()).status).toBe("ok");
  expect(fetch).not.toHaveBeenCalled();
});

it("checks the runtime backend origin for readiness", async () => {
  vi.stubEnv("API_BASE_URL", "http://backend:8000");
  const fetch = vi.fn().mockResolvedValue(new Response('{"status":"ok"}'));
  vi.stubGlobal("fetch", fetch);
  expect((await ready()).status).toBe(200);
  expect(fetch.mock.calls[0][0]).toBe("http://backend:8000/healthz");
});

it.each([new Response("unavailable", { status: 503 }), new Error("private host detail")])(
  "returns a generic 503 when the backend is unavailable: %s", async (result) => {
    vi.stubEnv("API_BASE_URL", "http://backend:8000");
    vi.stubGlobal("fetch", result instanceof Error
      ? vi.fn().mockRejectedValue(result) : vi.fn().mockResolvedValue(result));
    const response = await ready();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable" });
  },
);
