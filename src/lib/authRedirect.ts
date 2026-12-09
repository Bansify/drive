// Return-loop marker so Drive distinguishes a first sign-in redirect from
// an Accounts handoff that returned without an active session.
export const AUTH_RETURN_PARAM = "__drive_auth_return";

export function buildDriveSigninUrl(signinBase: string, returnTo: string): string {
  const target = new URL(returnTo);
  target.searchParams.set(AUTH_RETURN_PARAM, "1");

  const signin = new URL(signinBase);
  if (!signin.searchParams.has("choose")) {
    signin.searchParams.set("choose", "1");
  }
  signin.searchParams.set("next", target.toString());
  return signin.toString();
}

export function isAuthReturnUrl(href: string): boolean {
  try {
    return new URL(href).searchParams.get(AUTH_RETURN_PARAM) === "1";
  } catch {
    return false;
  }
}

export function clearAuthReturnMarker(href: string): string {
  try {
    const url = new URL(href);
    if (!url.searchParams.has(AUTH_RETURN_PARAM)) return href;
    url.searchParams.delete(AUTH_RETURN_PARAM);
    return url.toString();
  } catch {
    return href;
  }
}
