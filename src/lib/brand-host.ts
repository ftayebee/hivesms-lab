/**
 * Is this request host one of the platform's own (SMSFLOW BD) hosts, or a white-label reseller's
 * domain (docs/26-white-label.md)? Shared by proxy.ts and server code; no server-only imports.
 *
 * Platform hosts: the host of APP_URL, every host in PLATFORM_HOSTS (comma-separated, e.g.
 * "smsflowbd.com,www.smsflowbd.com"), and plain localhost / 127.0.0.1 for development.
 */
export function normalizeHost(host: string | null | undefined): string {
  return (host ?? "").trim().toLowerCase().split(",")[0].trim().replace(/:\d+$/, "").replace(/\.$/, "");
}

export function platformHosts(): string[] {
  const hosts = new Set<string>(["localhost", "127.0.0.1", "[::1]"]);
  try {
    if (process.env.APP_URL) hosts.add(normalizeHost(new URL(process.env.APP_URL).host));
  } catch {
    // ignore a malformed APP_URL here; env validation reports it
  }
  for (const h of (process.env.PLATFORM_HOSTS ?? "").split(",")) {
    if (h.trim()) hosts.add(normalizeHost(h));
  }
  return [...hosts];
}

export function isPlatformHost(host: string | null | undefined): boolean {
  const h = normalizeHost(host);
  if (!h) return true;
  const hosts = platformHosts();
  return hosts.includes(h) || hosts.includes(h.replace(/^www\./, ""));
}
