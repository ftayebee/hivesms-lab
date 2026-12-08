import { Eye, Scale, ShieldCheck, Wrench } from "lucide-react";
import { CtaBand, JsonLd, PageHero, Section, SectionHeading } from "@/components/marketing/blocks";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/config/site";
import { PromoStrip } from "@/components/marketing/promo";
import { img } from "@/content/marketing-images";


export const metadata = pageMetadata({
  title: "About us",
  description: "SMSFLOW BD is an SMS communication platform for businesses and developers in Bangladesh, built around transparency, reliability and responsible messaging.",
  path: "/about",
});

const principles = [
  { icon: Eye, t: "Transparent", b: "Rates, segments, VAT and refunds are visible before you pay or send. No hidden fees and no inflated statistics." },
  { icon: Wrench, t: "Built for builders", b: "A clean, versioned API with the details developers expect: idempotency, webhooks, clear errors and rate-limit headers." },
  { icon: ShieldCheck, t: "Responsible", b: "Consent tracking, opt-outs and review workflows keep messaging wanted, which keeps it deliverable." },
  { icon: Scale, t: "Honest about limits", b: "Delivery depends on providers and operators. We show what happened to each message instead of promising what nobody can guarantee." },
];

export default function AboutPage() {
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "About", path: "/about" }])} />
      <PageHero eyebrow="About us" title="SMS infrastructure that businesses can understand and trust" description={`${siteConfig.name} helps businesses in Bangladesh send the messages customers rely on.`} primary={{ label: "Get started", href: "/register" }} secondary={{ label: "Contact us", href: "/contact" }} image={img.team} />
      <PromoStrip />
      <Section labelledBy="why-h">
        <div className="grid gap-12 lg:grid-cols-2">
          <SectionHeading id="why-h" title="Why we built it" />
          <div className="space-y-4 text-base leading-relaxed text-muted-foreground">
            <p className="text-lg">SMS reaches almost everyone in Bangladesh, on any phone, without data. But most SMS services hide their real cost and their delivery results.</p>
            <p className="text-lg">So we built one where a shop owner runs a campaign without training, a developer adds OTPs in an afternoon, and finance can match every taka.</p>
          </div>
        </div>
      </Section>
      <Section tone="surface" labelledBy="principles-h">
        <SectionHeading id="principles-h" title="What we care about" />
        <ul className="mt-10 grid gap-4 md:grid-cols-2">
          {principles.map((p) => (
            <li key={p.t} className="flex gap-4 rounded-2xl border border-border bg-card p-6 shadow-xs">
              <p.icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <div>
                <h3 className="text-lg font-semibold">{p.t}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">{p.b}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>
      <CtaBand title="Work with us" description="Tell us about your messaging needs, or create an account and try the platform." primary={{ label: "Get started", href: "/register" }} secondary={{ label: "Contact us", href: "/contact" }} />
    </>
  );
}
