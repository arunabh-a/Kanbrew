import { Resend } from "resend";
import { ensureEmailEnv } from "./env.js";

let resendClient: Resend | undefined;
let cachedApiKey: string | undefined;

export function getResendClient(): Resend {
  ensureEmailEnv();

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("RESEND_API_KEY is not configured");
  }

  if (!resendClient || cachedApiKey !== apiKey) {
    resendClient = new Resend(apiKey);
    cachedApiKey = apiKey;
  }

  return resendClient;
}
