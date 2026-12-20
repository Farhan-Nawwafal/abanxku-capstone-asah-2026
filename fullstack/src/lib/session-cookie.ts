import { parse } from "cookie";
export const SESSION_COOKIE = "yonk_session";

export function sessionToken(headers: Headers) {
  const raw = parse(headers.get("cookie") ?? "")[SESSION_COOKIE];
  return raw && /^[a-f0-9]{64}$/.test(raw) ? raw : undefined;
}
