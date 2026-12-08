import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Code2, MessageCircleQuestion, ShieldCheck, Truck, Wallet } from "lucide-react";
import { Container, CtaBand, FaqList, JsonLd, PageHero, Section } from "@/components/marketing/blocks";
import { Reveal } from "@/components/marketing/motion";
import { Button } from "@/components/ui/button";
import { allFaqs, faqs } from "@/content/marketing";
import { img } from "@/content/marketing-images";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Frequently asked questions",
  description: "Answers about SMS pricing, segments, Bangla messages, masking and non-masking sender IDs, delivery reports, opt-outs and the SMS API.",
  path: "/faq",
});

const sections = [
  { id: "general", title: "General & pricing", icon: Wallet, items: faqs.general },
  { id: "delivery", title: "Delivery", icon: Truck, items: faqs.delivery },
  { id: "compliance", title: "Compliance & opt-outs", icon: ShieldCheck, items: faqs.compliance },
  { id: "developers", title: "Developers", icon: Code2, items: faqs.developers },
];

export default function FaqPage() {
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "FAQ", path: "/faq" }])} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: allFaqs.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
        }}
      />
      <PageHero eyebrow="FAQ" title="Questions? Quick answers." description="Everything about pricing, delivery, Bangla messages and the API." primary={{ label: "Create free account", href: "/register" }} secondary={{ label: "Contact us", href: "/contact" }} image={img.panel} />

      {/* Category cards */}
      <div className="relative z-10 -mt-10">
        <Container>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {sections.map((s, i) => (
              <Reveal as="li" key={s.id} delay={i * 60}>
                <a href={`#${s.id}`} className="group flex h-full items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-lg transition-transform hover:-translate-y-1">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[var(--mk-blue)] to-[var(--mk-teal)] text-white">
                    <s.icon className="size-5" aria-hidden />
                  </span>
                  <span>
                    <span className="block text-base font-semibold group-hover:text-primary">{s.title}</span>
                    <span className="block text-sm text-muted-foreground">{s.items.length} questions</span>
                  </span>
                </a>
              </Reveal>
            ))}
          </ul>
        </Container>
      </div>

      {sections.map((s, i) => (
        <Section key={s.id} id={s.id} labelledBy={`${s.id}-h`} tone={i % 2 ? "surface" : "default"} className="scroll-mt-24 py-16 md:py-20">
          <div className="grid gap-8 lg:grid-cols-[18rem_1fr]">
            <Reveal className="lg:sticky lg:top-28 lg:self-start">
              <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
                <s.icon className="size-6" aria-hidden />
              </span>
              <h2 id={`${s.id}-h`} className="mt-4 text-2xl font-semibold tracking-tight md:text-3xl">
                {s.title}
              </h2>
            </Reveal>
            <Reveal delay={80}>
              <FaqList items={s.items} withSchema={false} />
            </Reveal>
          </div>
        </Section>
      ))}

      {/* Still need help */}
      <Section labelledBy="help-h" className="pb-0 md:pb-0">
        <Reveal>
          <div className="grid overflow-hidden rounded-3xl border border-border bg-card shadow-lg md:grid-cols-2">
            <div className="relative min-h-64">
              <Image src={img.support.src} alt={img.support.alt} fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" placeholder="blur" />
            </div>
            <div className="flex flex-col justify-center p-8 md:p-12">
              <MessageCircleQuestion className="size-8 text-primary" aria-hidden />
              <h2 id="help-h" className="mt-4 text-3xl font-semibold tracking-tight">
                Still have a question?
              </h2>
              <p className="mt-3 text-lg text-muted-foreground">Our team in Dhaka answers quickly, in Bangla or English.</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Button asChild size="lg" className="mk-btn h-12 rounded-full px-6 text-base">
                  <Link href="/contact">
                    Talk to us <ArrowRight />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="secondary" className="h-12 rounded-full px-6 text-base">
                  <Link href="/docs">Read the docs</Link>
                </Button>
              </div>
            </div>
          </div>
        </Reveal>
      </Section>

      <CtaBand title="Ready to send your first SMS?" description="Free account, simple panel, pay only for what you send." primary={{ label: "Get started", href: "/register" }} secondary={{ label: "See pricing", href: "/pricing" }} />
    </>
  );
}
