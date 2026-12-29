/** Server configuration. Browser requests always use the same-origin /api proxy. */
export function configuredUrl(name: "SITE_URL" | "API_BASE_URL", development: string) {
  const value = process.env[name] || (process.env.NODE_ENV !== "production" ? development : "");
  if (!value) throw new Error(`${name} is required in production`);
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new Error(`${name} must be an HTTP(S) origin without credentials or a path`);
  }
  if (name === "SITE_URL" && process.env.NODE_ENV === "production" && url.protocol !== "https:") {
    throw new Error("Production SITE_URL must use HTTPS");
  }
  return url.origin;
}
export const backendUrl = () => configuredUrl("API_BASE_URL", "http://127.0.0.1:8000");
