import { issueWriteRoute } from "./control-plane-route.js";

/** Authentication runs before Express route matching. Never retain resource
 * parameters, query strings or unknown paths, even on reads or malformed URLs.
 * These labels describe route families, not an assertion of authorization. */
export function authenticationRouteMetadata(method: string, url: string) {
  const normalizedMethod = method.toUpperCase();
  return {
    method: ["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"].includes(normalizedMethod)
      ? normalizedMethod : "OTHER",
    route: issueWriteRoute("POST", url) ? "/api/issues/:resource" : "unmatched",
  };
}

// Request-local, server-owned marking survives until HTTP completion without
// mutating actor identity or allowing a header/body field to select log policy.
const authenticationFailures = new WeakMap<object, ReturnType<typeof authenticationRouteMetadata>>();
export function markAuthenticationFailure(req: { method: string; originalUrl: string }) {
  authenticationFailures.set(req, authenticationRouteMetadata(req.method, req.originalUrl));
}
export function authenticationFailureMetadata(req: object) {
  return authenticationFailures.get(req);
}
