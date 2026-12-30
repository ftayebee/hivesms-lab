import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { footerNav } from "@/config/navigation";
import { siteConfig } from "@/config/site";

export function SiteFooter({ contact = siteConfig.contact }: { contact?: typeof siteConfig.contact }) {
  return (
    <footer className="mk-dark relative overflow-hidden">
      <div aria-hidden className="mk-grid pointer-events-none absolute inset-0 opacity-60" />
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-72 w-[50rem] -translate-x-1/2 rounded-full bg-[var(--mk-blue)]/25 blur-[120px]" />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-12 pb-14 pt-16 lg:grid-cols-[1.3fr_2fr]">
          <div className="max-w-sm">
            <Logo tone="dark" />
            <p className="mt-4 text-sm leading-relaxed text-white/70">{siteConfig.description}</p>
            <address className="mt-6 space-y-2.5 text-sm not-italic text-white/80">
              {contact.address && (
                <p className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-[var(--mk-teal)]" aria-hidden />
                  {contact.address}
                </p>
              )}
              <p className="flex items-center gap-2.5">
                <Mail className="size-4 shrink-0 text-[var(--mk-teal)]" aria-hidden />
                <a className="hover:text-white" href={`mailto:${contact.email}`}>
                  {contact.email}
                </a>
              </p>
              {contact.phone && (
                <p className="flex items-center gap-2.5">
                  <Phone className="size-4 shrink-0 text-[var(--mk-teal)]" aria-hidden />
                  {contact.phone}
                </p>
              )}
            </address>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {footerNav.map((col) => (
              <div key={col.title}>
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-white/55">{col.title}</h2>
                <ul className="mt-4 space-y-2.5">
                  {col.links.map((l) => (
                    <li key={l.href}>
                      <Link href={l.href} className="text-[15px] text-white/80 transition-colors hover:text-white">
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-3 border-t border-white/10 py-6 text-xs text-white/60 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {siteConfig.legalName}. All prices in BDT. VAT shown separately.
          </p>
          <p>Message delivery depends on the connected SMS provider and mobile operators.</p>
        </div>
      </div>
    </footer>
  );
}
