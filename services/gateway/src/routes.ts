/**
 * Which path prefix goes to which service. Mirrors docs/API_ENDPOINTS.md.
 * Each phase adds its services here (catalog, inventory, cart, order, payment...).
 */
export interface ServiceRoute {
  prefix: string;
  target: string;
}

export interface UpstreamUrls {
  identity: string;
}

export function buildRouteTable(urls: UpstreamUrls): ServiceRoute[] {
  const routes: ServiceRoute[] = [
    { prefix: "/auth", target: urls.identity },
    { prefix: "/users", target: urls.identity },
    { prefix: "/admin/users", target: urls.identity },
  ];
  // Longest prefix first, so "/admin/users" wins over a future "/admin".
  return routes.sort((a, b) => b.prefix.length - a.prefix.length);
}

export function matchRoute(routes: ServiceRoute[], path: string): ServiceRoute | undefined {
  return routes.find((r) => path === r.prefix || path.startsWith(`${r.prefix}/`));
}

/**
 * Service-to-service endpoints ("Internal" in API_ENDPOINTS.md). Services call
 * each other directly on the private network; from the internet these must
 * not exist, so the gateway answers 404.
 */
const INTERNAL_ROUTES: { method: string; path: RegExp }[] = [
  { method: "POST", path: /^\/inventory\/(reserve|release|commit)\/?$/ },
  { method: "POST", path: /^\/payments\/intent\/?$/ },
];

export function isInternalRoute(method: string, path: string): boolean {
  return INTERNAL_ROUTES.some((r) => r.method === method && r.path.test(path));
}

/** Endpoints attackers brute-force; they get a much lower rate limit. */
export const SENSITIVE_AUTH_PATHS = [
  "/auth/login",
  "/auth/register",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/refresh",
];
