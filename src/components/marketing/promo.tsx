import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Check, Languages, LayoutDashboard, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Container, Eyebrow } from "@/components/marketing/blocks";
import { Reveal } from "@/components/marketing/motion";
import { cn } from "@/lib/utils";

const perks = [
  { icon: LayoutDashboard, t: "Free account & panel", b: "No setup fee" },
  { icon: Wallet, t: "Pay per SMS in BDT", b: "No monthly fee" },
  { icon: Languages, t: "Bangla & English", b: "Unicode built in" },
  { icon: BadgeCheck, t: "Live delivery reports", b: "Every message tracked" },
];

/** Benefits strip that sits right under a page hero, overlapping it. */
export function PromoStrip({ cta = { label: "Create free account", href: "/register" } }: { cta?: { label: string; href: string } }) {
  return (
    <div className="relative z-10 -mt-10 mb-2">
      <Container>
        <Reveal>
          <div className="grid items-center gap-4 rounded-3xl border border-border bg-card p-4 shadow-xl sm:p-5 lg:grid-cols-[1fr_auto]">
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {perks.map((p) => (
                <li key={p.t} className="flex items-center gap-3 rounded-2xl p-2">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[var(--mk-blue)] to-[var(--mk-teal)] text-white">
                    <p.icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold leading-tight">{p.t}</span>
                    <span className="block text-sm text-muted-foreground">{p.b}</span>
                  </span>
                </li>
              ))}
            </ul>
            <Button asChild size="lg" className="mk-btn h-12 rounded-full px-6 text-base">
              <Link href={cta.href}>
                {cta.label} <ArrowRight />
              </Link>
            </Button>
          </div>
        </Reveal>
      </Container>
    </div>
  );
}

/**
 * Answer-first block for search and AI answer engines: the question as a heading, a one or two
 * sentence direct answer, then scannable key facts. Optional photo beside it.
 */
export function AnswerBox({
  id,
  question,
  answer,
  facts,
  image,
}: {
  id: string;
  question: string;
  answer: string;
  facts: string[];
  image?: { src: StaticImageData; alt: string };
}) {
  return (
    <section aria-labelledby={id} className="py-20 md:py-24">
      <Container>
        <div className={cn("grid gap-12 lg:items-center [&>*]:min-w-0", image && "lg:grid-cols-2")}>
          {image && (
            <Reveal className="overflow-hidden rounded-3xl shadow-lg">
              <Image src={image.src} alt={image.alt} sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[4/3] w-full object-cover" placeholder="blur" />
            </Reveal>
          )}
          <Reveal delay={100}>
            <Eyebrow>In short</Eyebrow>
            <h2 id={id} className="mt-4 text-3xl font-semibold tracking-[-0.025em] text-balance md:text-[2.5rem] md:leading-[1.1]">
              {question}
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-foreground/85 md:text-xl">{answer}</p>
            <ul className="mt-7 grid gap-3 sm:grid-cols-2">
              {facts.map((f) => (
                <li key={f} className="flex gap-3 rounded-2xl border border-border bg-card p-4 text-[15px] font-medium shadow-xs">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
                    <Check className="size-3" strokeWidth={3} aria-hidden />
                  </span>
                  {f}
                </li>
              ))}
            </ul>
          </Reveal>
        </div>
      </Container>
    </section>
  );
}
