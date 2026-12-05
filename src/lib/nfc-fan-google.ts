import "server-only";
import { fanGoogleConfig } from "./fan-google";

export function fanGoogle() {
  if (process.env.VERCEL_ENV === "preview") return null;
  const config = fanGoogleConfig(process.env);
  if (config && !config.baseURL.startsWith("https://") && process.env.VERCEL) return null;
  return config;
}
