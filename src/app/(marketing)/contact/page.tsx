import { Suspense } from "react";
import { Clock, Mail, MapPin, Phone, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { Container, JsonLd, PageHero } from "@/components/marketing/blocks";
import { img } from "@/content/marketing-images";
import { ContactForm } from "@/components/marketing/contact-form";
import { getSiteContent } from "@/services/settings";
import { siteConfig } from "@/config/site";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Contact sales and support",
  description: "Contact the SMSFLOW BD team about pricing, sender IDs, API integration or support.",
  path: "/contact",
});

export const revalidate = 300;

export default async function ContactPage() {
  const { contactResolved: c } = await getSiteContent();
  const emails =
    c.salesEmail === c.supportEmail
      ? [{ icon: Mail, label: "Email", value: c.supportEmail, href: `mailto:${c.supportEmail}` }]
      : [
          { icon: Mail, label: "Sales", value: c.salesEmail, href: `mailto:${c.salesEmail}` },
          { icon: Mail, label: "Support", value: c.supportEmail, href: `mailto:${c.supportEmail}` },
        ];
  const items: { icon: typeof Mail; label: string; value: string; href?: string }[] = [
    ...emails,
    { icon: Phone, label: "Phone", value: c.phone },
    { icon: MapPin, label: "Office", value: c.address },
    { icon: Clock, label: "Hours", value: c.hours },
  ].filter((i) => Boolean(i.value));
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Contact", path: "/contact" }])} />
      <JsonLd data={{ "@context": "https://schema.org", "@type": "Organization", name: siteConfig.name, url: siteConfig.url, email: c.email, contactPoint: [{ "@type": "ContactPoint", contactType: "sales", email: c.salesEmail, areaServed: "BD", availableLanguage: ["en", "bn"] }] }} />
      <PageHero eyebrow="Contact" title="Talk to a real person." description="Pricing, sender IDs, white label or the API. We reply fast, in Bangla or English." image={img.support} />
      <Container className="grid gap-12 py-16 md:py-20 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <h2 className="text-3xl font-semibold tracking-tight">Reach us directly</h2>
          <ul className="mt-8 space-y-4">
            {items.map((i) => (
              <li key={i.label} className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[var(--mk-blue)] to-[var(--mk-teal)] text-white">
                  <i.icon className="size-5" aria-hidden />
                </span>
                <div className="text-[15px]">
                  <p className="font-medium">{i.label}</p>
                  {i.href ? (
                    <a href={i.href} className="text-muted-foreground hover:text-primary">
                      {i.value}
                    </a>
                  ) : (
                    <p className="text-muted-foreground">{i.value}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-8 flex gap-3 rounded-2xl border border-border bg-surface p-4 text-[15px]">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <p className="text-muted-foreground">
              Received a suspicious or unwanted SMS from a sender on this platform?{" "}
              <Link href="/report-abuse" className="font-medium text-primary hover:underline">
                Report abuse
              </Link>
              .
            </p>
          </div>
        </div>
        <div className="h-fit rounded-3xl border border-border bg-card p-6 shadow-xl md:p-10">
          <h2 className="mb-6 text-2xl font-semibold tracking-tight">Send us a message</h2>
          <Suspense>
            <ContactForm />
          </Suspense>
        </div>
      </Container>
    </>
  );
}
