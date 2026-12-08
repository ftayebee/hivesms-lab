import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { ArrowRight, Check, Plus, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Reveal, Spotlight } from "@/components/marketing/motion";
import { cn } from "@/lib/utils";

export function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8", className)}>{children}</div>;
}

export function Section({ id, className, children, tone = "default", labelledBy }: { id?: string; className?: string; children: React.ReactNode; tone?: "default" | "surface" | "dark"; labelledBy?: string }) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={cn(
        "relative py-20 md:py-28",
        tone === "surface" && "bg-surface",
        tone === "dark" && "mk-dark overflow-hidden",
        className,
      )}
    >
      <Container className="relative">{children}</Container>
    </section>
  );
}

/** Small pill label above section titles. */
export function Eyebrow({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <p className={cn("mk-eyebrow", dark ? "border border-white/15 bg-white/5 text-white/80" : "border border-border bg-card text-muted-foreground shadow-xs")}>
      <span className="size-1.5 rounded-full bg-[var(--mk-teal)] shadow-[0_0_10px_var(--mk-teal)] ml-2" aria-hidden />
      {children}
    </p>
  );
}

export function SectionHeading({ id, title, description, eyebrow, align = "left", className, dark }: { id?: string; title: React.ReactNode; description?: string; eyebrow?: string; align?: "left" | "center"; className?: string; dark?: boolean }) {
  return (
    <Reveal className={cn("max-w-2xl", align === "center" && "mx-auto flex flex-col items-center text-center", className)}>
      {eyebrow && (
        <div className="mb-4">
          <Eyebrow dark={dark}>{eyebrow}</Eyebrow>
        </div>
      )}
      <h2 id={id} className="text-3xl font-semibold tracking-[-0.025em] text-balance md:text-[2.75rem] md:leading-[1.1]">
        {title}
      </h2>
      {description && <p className={cn("mt-4 text-lg leading-relaxed md:text-xl", dark ? "text-white/80" : "text-muted-foreground")}>{description}</p>}
    </Reveal>
  );
}

export function PageHero({ eyebrow, title, description, primary, secondary, children, image }: { eyebrow?: string; title: string; description: string; primary?: { label: string; href: string }; secondary?: { label: string; href: string }; children?: React.ReactNode; image?: { src: StaticImageData; alt: string } }) {
  const side = children ?? (image && <HeroImage {...image} />);
  return (
    <section data-dark-hero className="mk-dark relative -mt-[4.5rem] overflow-hidden pt-[4.5rem]">
      <div aria-hidden className="mk-grid pointer-events-none absolute inset-0" />
      <div aria-hidden className="pointer-events-none absolute -bottom-40 left-1/2 h-80 w-[60rem] -translate-x-1/2 rounded-full bg-[var(--mk-blue)]/20 blur-[120px]" />
      <Container className={cn("relative grid gap-12 py-20 md:py-24 [&>*]:min-w-0", side && "lg:grid-cols-[1.05fr_1fr] lg:items-center")}>
        <Reveal className="max-w-2xl">
          {eyebrow && (
            <div className="mb-5">
              <Eyebrow dark>{eyebrow}</Eyebrow>
            </div>
          )}
          <h1 className="text-4xl font-semibold tracking-[-0.03em] text-balance md:text-[3.5rem] md:leading-[1.05]">{title}</h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/80 md:text-xl">{description}</p>
          {(primary || secondary) && (
            <div className="mt-9 flex flex-wrap gap-3">
              {primary && (
                <Button asChild size="lg" className="mk-btn h-12 rounded-full px-6">
                  <Link href={primary.href}>
                    {primary.label} <ArrowRight />
                  </Link>
                </Button>
              )}
              {secondary && (
                <Button asChild size="lg" variant="outline" className="h-12 rounded-full border-white/20 bg-white/5 px-6 text-white backdrop-blur hover:bg-white/10">
                  <Link href={secondary.href}>{secondary.label}</Link>
                </Button>
              )}
            </div>
          )}
        </Reveal>
        {side && (
          <Reveal delay={150} className="text-foreground">
            {side}
          </Reveal>
        )}
      </Container>
    </section>
  );
}

/** Photo for a page hero: rounded, glowing frame. */
export function HeroImage({ src, alt }: { src: StaticImageData; alt: string }) {
  return (
    <div className="relative">
      <div aria-hidden className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-[radial-gradient(closest-side,rgba(34,211,166,0.3),rgba(79,108,255,0.2)_60%,transparent)] blur-2xl" />
      <div className="overflow-hidden rounded-3xl border border-white/15 shadow-2xl">
        <Image src={src} alt={alt} priority sizes="(min-width: 1024px) 45vw, 100vw" className="aspect-[4/3] w-full object-cover" placeholder="blur" />
      </div>
    </div>
  );
}

/** Image beside text in a section, with optional floating caption chip. */
export function MediaSplit({ image, children, reverse }: { image: { src: StaticImageData; alt: string }; children: React.ReactNode; reverse?: boolean }) {
  return (
    <div className="grid gap-12 lg:grid-cols-2 lg:items-center [&>*]:min-w-0">
      <Reveal className={cn("overflow-hidden rounded-3xl shadow-lg", reverse && "lg:order-last")}>
        <Image src={image.src} alt={image.alt} sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[4/3] w-full object-cover" placeholder="blur" />
      </Reveal>
      <div>{children}</div>
    </div>
  );
}

export interface FeatureItem {
  icon: LucideIcon;
  title: string;
  body: string;
  href?: string;
}

/** Feature cards with a pointer-following spotlight border. */
export function FeatureGrid({ items, columns = 3 }: { items: FeatureItem[]; columns?: 2 | 3 | 4 }) {
  const cols = { 2: "md:grid-cols-2", 3: "md:grid-cols-2 lg:grid-cols-3", 4: "md:grid-cols-2 lg:grid-cols-4" };
  return (
    <ul className={cn("grid gap-4", cols[columns])}>
      {items.map((f, i) => (
        <Reveal as="li" key={f.title} delay={(i % 3) * 80}>
          <Spotlight className="group h-full rounded-2xl border border-border p-6 shadow-xs transition-shadow hover:shadow-md">
            <span className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-[var(--mk-blue)] to-[var(--mk-teal)] text-white shadow-[0_8px_20px_-8px_var(--mk-blue)] transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:rotate-[-4deg]">
              <f.icon className="size-5" aria-hidden />
            </span>
            <h3 className="mt-5 text-lg font-semibold tracking-tight">{f.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{f.body}</p>
            {f.href && (
              <Link href={f.href} className="mt-4 inline-flex items-center gap-1 text-[15px] font-medium text-primary after:absolute after:inset-0 hover:gap-2 transition-[gap]">
                Learn more <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            )}
          </Spotlight>
        </Reveal>
      ))}
    </ul>
  );
}

export function CheckList({ items, className }: { items: string[]; className?: string }) {
  return (
    <ul className={cn("space-y-3", className)}>
      {items.map((i) => (
        <li key={i} className="flex gap-3 text-base leading-relaxed">
          <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
            <Check className="size-3" strokeWidth={3} aria-hidden />
          </span>
          <span>{i}</span>
        </li>
      ))}
    </ul>
  );
}

/** Horizontal (desktop) / vertical (mobile) process flow with a glowing connector. */
export function FlowSteps({ steps, note }: { steps: { title: string; body?: string; icon?: LucideIcon }[]; note?: string }) {
  return (
    <div>
      <ol className="relative grid gap-4 md:grid-flow-col md:auto-cols-fr">
        <span aria-hidden className="absolute left-8 right-8 top-[1.85rem] hidden h-px bg-gradient-to-r from-[var(--mk-blue)] via-[var(--mk-teal)] to-[var(--mk-blue)] opacity-40 md:block" />
        {steps.map((s, i) => (
          <Reveal as="li" key={s.title} delay={i * 90} className="relative">
            <div className="h-full rounded-2xl border border-border bg-card p-5 shadow-xs transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-md">
              <span className="relative grid size-8 place-items-center rounded-full bg-gradient-to-br from-[var(--mk-blue)] to-[var(--mk-teal)] text-xs font-semibold text-white tabular shadow-[0_0_0_6px_var(--card)]">{i + 1}</span>
              <p className="mt-4 text-base font-semibold">{s.title}</p>
              {s.body && <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">{s.body}</p>}
            </div>
          </Reveal>
        ))}
      </ol>
      {note && <p className="mt-4 text-sm text-muted-foreground">{note}</p>}
    </div>
  );
}

/** Accessible FAQ list (native details/summary) plus FAQPage structured data. */
export function FaqList({ items, withSchema = true }: { items: { q: string; a: string }[]; withSchema?: boolean }) {
  const schema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
  };
  return (
    <div className="space-y-3">
      {items.map((item) => (
        <details key={item.q} className="group rounded-2xl border border-border bg-card px-5 shadow-xs transition-shadow open:shadow-md">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-base font-semibold [&::-webkit-details-marker]:hidden">
            {item.q}
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground transition-[transform,background-color,color] duration-300 group-open:rotate-45 group-open:bg-primary group-open:text-primary-foreground">
              <Plus className="size-4" aria-hidden />
            </span>
          </summary>
          <p className="pb-5 pr-10 text-[15px] leading-relaxed text-muted-foreground">{item.a}</p>
        </details>
      ))}
      {withSchema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }} />}
    </div>
  );
}

export function CtaBand({ title, description, primary, secondary }: { title: string; description: string; primary: { label: string; href: string }; secondary?: { label: string; href: string } }) {
  return (
    <section className="bg-background py-16 md:py-24">
      <Container>
        <Reveal>
          <div className="mk-dark relative overflow-hidden rounded-[2rem] px-6 py-16 text-center md:px-12 md:py-20">
            <div aria-hidden className="mk-grid pointer-events-none absolute inset-0" />
            <div aria-hidden className="pointer-events-none absolute -left-20 -top-24 size-80 rounded-full bg-[var(--mk-blue)]/40 blur-[100px]" />
            <div aria-hidden className="pointer-events-none absolute -bottom-24 -right-16 size-80 rounded-full bg-[var(--mk-teal)]/30 blur-[100px]" />
            <div className="relative mx-auto max-w-2xl">
              <h2 className="text-3xl font-semibold tracking-[-0.03em] text-balance md:text-5xl">{title}</h2>
              <p className="mx-auto mt-4 max-w-lg text-lg text-white/80 md:text-xl">{description}</p>
              <div className="mt-9 flex flex-wrap justify-center gap-3">
                <Button asChild size="lg" className="mk-btn h-12 rounded-full px-7">
                  <Link href={primary.href}>
                    {primary.label} <ArrowRight />
                  </Link>
                </Button>
                {secondary && (
                  <Button asChild size="lg" variant="outline" className="h-12 rounded-full border-white/20 bg-white/5 px-7 text-white hover:bg-white/10">
                    <Link href={secondary.href}>{secondary.label}</Link>
                  </Button>
                )}
              </div>
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}

export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
