import path from "node:path";
import dotenv from "dotenv";

let envLoaded = false;

/**
 * Lazily loads packages/email/.env without overriding variables
 * already configured by the host application.
 */
export function ensureEmailEnv(): void {
  if (envLoaded) return;
  envLoaded = true;

  dotenv.config({
    path: path.resolve(import.meta.dirname, "../.env"),
    quiet: true,
  });
}
