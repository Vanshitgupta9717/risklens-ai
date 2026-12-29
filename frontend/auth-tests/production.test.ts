import { afterEach, describe, expect, it, vi } from "vitest";
import { apiResponse } from "@/lib/utils";
import { backendUrl, configuredUrl } from "@/lib/server-config";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });
describe("production configuration", () => {
  it("requires an explicit backend in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("API_BASE_URL", "");
    expect(backendUrl).toThrow("required in production");
  });
  it("validates origins and normalizes a trailing slash", () => {
    vi.stubEnv("SITE_URL", "https://risklens.example/");
    expect(configuredUrl("SITE_URL", "")).toBe("https://risklens.example");
    vi.stubEnv("SITE_URL", "https://risklens.example/path");
    expect(() => configuredUrl("SITE_URL", "")).toThrow();
  });
});
describe("cold start recovery", () => {
  it("retries a temporary GET failure", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValueOnce(new Response("starting", { status: 503 }))
      .mockResolvedValueOnce(new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    const pending = apiResponse("/dashboard/summary");
    await vi.runAllTimersAsync();
    expect((await pending).status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("never repeats a mutation or an authentication failure", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{"detail":"Unavailable"}', { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    await expect(apiResponse("/chat", { method: "POST" })).rejects.toThrow("Unavailable");
    expect(fetch).toHaveBeenCalledTimes(1);
    fetch.mockReset().mockResolvedValue(new Response('{"detail":"Sign in"}', { status: 401 }));
    await expect(apiResponse("/transactions")).rejects.toThrow("Sign in");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("honors caller cancellation without retrying", async () => {
    const controller = new AbortController(); controller.abort();
    const fetch = vi.fn().mockRejectedValue(controller.signal.reason);
    vi.stubGlobal("fetch", fetch);
    await expect(apiResponse("/transactions", { signal: controller.signal })).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
