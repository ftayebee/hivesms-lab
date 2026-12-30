/**
 * Shown on a reseller's domain (docs/26-white-label.md) that has no live brand: suspended, cancelled
 * or not reachable right now. Deliberately unbranded, so the domain never shows our name instead.
 */
export function SiteUnavailable({ host }: { host: string | null }) {
  return (
    <main id="main" className="grid min-h-dvh place-items-center bg-background px-4 text-center">
      <div className="max-w-md">
        <h1 className="text-2xl font-semibold tracking-tight">This site is not available right now</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {host ? <span className="font-medium text-foreground">{host}</span> : "This address"} is temporarily offline. Please try again later or
          contact the company that gave you this address.
        </p>
      </div>
    </main>
  );
}
