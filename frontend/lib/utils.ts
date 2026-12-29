import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)); }
export function money(amount: string | number, currency = "INR", compact = false) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: compact ? 1 : 2, notation: compact ? "compact" : "standard" }).format(Number(amount));
}
function errorDetail(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail.map((item) => {
      if (item && typeof item === "object") {
        const field = item.loc?.filter((part: string) => part !== "body").join(" · ");
        return `${field ? `${field}: ` : ""}${item.msg || "Invalid value"}`;
      }
      return String(item);
    }).join("\n");
  }
  if (detail && typeof detail === "object" && "errors" in detail && Array.isArray(detail.errors)) {
    return detail.errors.map((e) => `Row ${e.row} · ${e.field}: ${e.message}`).join("\n");
  }
  return "The request could not be completed. Please try again.";
}
export async function apiResponse(path: string, options?: RequestInit): Promise<Response> {
  const timeout = AbortSignal.timeout(120_000);
  const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let response: Response | undefined;
  const readOnly = ["GET", "HEAD"].includes((options?.method || "GET").toUpperCase());
  // Retry only safe reads. Mutations may have completed even when their response was lost.
  for (let attempt = 0; attempt < (readOnly ? 3 : 1); attempt++) {
    try {
      response = await fetch(`/api${path}`, { cache: "no-store", ...options, signal });
      if (!readOnly || ![502, 503, 504].includes(response.status) || attempt === 2) break;
      await response.body?.cancel();
    } catch (error) {
      if (options?.signal?.aborted) throw error;
      if (signal.aborted || !readOnly || attempt === 2) {
        throw new Error(timeout.aborted
          ? "The backend took too long to respond. Refresh to check whether your change completed before trying again."
          : "Cannot reach the backend. It may be starting up. Please try again shortly.");
      }
    }
    await new Promise<void>((resolve, reject) => {
      signal.throwIfAborted();
      const abort = () => { clearTimeout(timer); reject(signal.reason); };
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", abort);
        resolve();
      }, (attempt + 1) * 1500 + Math.random() * 500);
      signal.addEventListener("abort", abort, { once: true });
    });
  }
  if (!response) throw new Error("Workspace service unavailable. Please try again.");
  if (!response.ok) {
    const body = await response.json().catch(() => ({ detail: "Backend unavailable. Check your connection and try again." }));
    throw new Error(errorDetail(body?.detail));
  }
  return response;
}
export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await apiResponse(path, options);
  if (response.status === 204) return undefined as T;
  try {
    return await response.json();
  } catch {
    throw new Error("The backend returned an invalid response. Please try again.");
  }
}
