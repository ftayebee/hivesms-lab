import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CtaBand, JsonLd, PageHero, Section } from "@/components/marketing/blocks";
import { solutions } from "@/content/marketing";
import Image from "next/image";
import { PromoStrip } from "@/components/marketing/promo";
import { img, solutionImage } from "@/content/marketing-images";
import { breadcrumbJsonLd, pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "SMS solutions by industry",
  description: "How e-commerce, education, healthcare, banking, retail, logistics, NGOs and software companies in Bangladesh use SMS for notifications, OTPs and campaigns.",
  path: "/solutions",
});

export default function SolutionsPage() {
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Solutions", path: "/solutions" }])} />
      <PageHero eyebrow="Solutions" title="SMS for the way your industry works" description="Ready-made use cases and example messages for your sector." primary={{ label: "Get started", href: "/register" }} secondary={{ label: "Talk to sales", href: "/contact" }} image={img.rider} />
      <PromoStrip />
      <Section labelledBy="sol-h">
        <h2 id="sol-h" className="sr-only">
          Industries
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {solutions.map((s) => (
            <li key={s.slug}>
              <Link href={`/solutions/${s.slug}`} className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs transition-[transform,box-shadow] hover:-translate-y-1 hover:shadow-lg">
                <span className="relative block aspect-[16/10] overflow-hidden">
                  <Image src={img[solutionImage[s.slug]].src} alt="" fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover transition-transform duration-500 group-hover:scale-105" placeholder="blur" />
                </span>
                <span className="flex flex-1 flex-col p-5">
                <h3 className="text-lg font-semibold group-hover:text-primary">{s.name}</h3>
                <p className="mt-2 flex-1 text-[15px] text-muted-foreground">{s.summary}</p>
                <span className="mt-4 inline-flex items-center gap-1 text-[15px] font-medium text-primary">
                  View use cases <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
      <CtaBand title="Don't see your industry?" description="Tell us what you need to send and we'll help you set it up." primary={{ label: "Contact us", href: "/contact" }} />
    </>
  );
}
