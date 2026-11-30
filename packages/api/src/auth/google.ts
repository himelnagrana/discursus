import { z } from "zod";
import type { AppConfig } from "../config.js";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture?: string;
}

export function googleRedirectUri(cfg: AppConfig): string {
  return `${cfg.PUBLIC_API_URL.replace(/\/$/, "")}/api/auth/google/callback`;
}

export function buildGoogleAuthUrl(cfg: AppConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: cfg.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: googleRedirectUri(cfg),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  return `${AUTH_URL}?${params.toString()}`;
}

/** Exchanges the authorization code for an access token, then reads the OIDC userinfo. */
export async function exchangeGoogleCode(
  cfg: AppConfig,
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleProfile> {
  const tokenRes = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cfg.GOOGLE_CLIENT_ID ?? "",
      client_secret: cfg.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: googleRedirectUri(cfg),
      grant_type: "authorization_code",
    }).toString(),
  });
  if (!tokenRes.ok) throw new Error(`Google token exchange failed: ${tokenRes.status}`);

  const token = z.object({ access_token: z.string() }).parse(await tokenRes.json());

  const infoRes = await fetchImpl(USERINFO_URL, {
    headers: { authorization: `Bearer ${token.access_token}` },
  });
  if (!infoRes.ok) throw new Error(`Google userinfo failed: ${infoRes.status}`);

  const info = z
    .object({
      sub: z.string(),
      email: z.email(),
      email_verified: z.boolean().optional(),
      name: z.string().optional(),
      picture: z.string().optional(),
    })
    .parse(await infoRes.json());

  return {
    sub: info.sub,
    email: info.email.toLowerCase(),
    emailVerified: info.email_verified ?? false,
    name: info.name ?? info.email,
    picture: info.picture,
  };
}
