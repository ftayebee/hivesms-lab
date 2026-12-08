import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BarChart3,
  BookUser,
  Boxes,
  CalendarClock,
  Check,
  ClipboardCheck,
  Code2,
  FileSpreadsheet,
  Globe,
  MousePointerClick,
  Palette,
  Tags,
  GraduationCap,
  HeartPulse,
  Landmark,
  LayoutTemplate,
  ListChecks,
  MailX,
  Megaphone,
  ScrollText,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
  Users,
  Zap,
  Building2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Container, CtaBand, Eyebrow, FaqList, FeatureGrid, FlowSteps, JsonLd, Section, SectionHeading } from "@/components/marketing/blocks";
import { FlowScene } from "@/components/marketing/flow-scene";
import { PhoneMock } from "@/components/marketing/phone-mock";
import { Reveal, Spotlight } from "@/components/marketing/motion";
import { SegmentPlayground } from "@/components/marketing/segment-playground";
import { faqs } from "@/content/marketing";
import { siteConfig } from "@/config/site";
import entrepreneur from "../../../public/images/marketing/smsflow-entrepreneur.webp";
import panel from "../../../public/images/marketing/smsflow-panel.webp";
import reseller from "../../../public/images/marketing/smsflow-reseller.webp";
import rider from "../../../public/images/marketing/smsflow-rider.webp";
import team from "../../../public/images/marketing/smsflow-team.webp";

export const metadata: Metadata = {
  title: { absolute: `${siteConfig.name}: Bulk SMS, OTP and SMS API platform for Bangladesh` },
  description:
    "Send bulk, transactional and promotional SMS across Bangladesh from one dashboard or a REST API. Delivery reports, Bangla support, BDT billing and team controls.",
  alternates: { canonical: "/" },
  openGraph: { title: `${siteConfig.name}: SMS platform for Bangladesh`, description: siteConfig.description, url: "/" },
};

const features = [
  { icon: BadgeCheck, title: "Branded sender ID", body: "Request and manage your own sender name. Approval depends on the provider and operators." },
  { icon: BookUser, title: "Contacts & groups", body: "Import CSV files, organise with groups and tags, and track consent per contact." },
  { icon: CalendarClock, title: "Scheduling", body: "Plan campaigns for any date and time in Bangladesh time (Asia/Dhaka)." },
  { icon: ListChecks, title: "Delivery reports", body: "Every message's status and failure reason, updated as operator reports arrive." },
  { icon: LayoutTemplate, title: "Templates", body: "Reusable messages with {{name}} style variables for personal touches." },
  { icon: Users, title: "Team roles", body: "Owner, Admin, Manager, Developer or Viewer. Everyone sees what they need." },
];

const industries = [
  { icon: ShoppingBag, label: "E-commerce", href: "/solutions/ecommerce" },
  { icon: GraduationCap, label: "Education", href: "/solutions/education" },
  { icon: HeartPulse, label: "Healthcare", href: "/solutions/healthcare" },
  { icon: Store, label: "Retail", href: "/solutions/retail" },
  { icon: Boxes, label: "SaaS & software", href: "/solutions/software" },
  { icon: Landmark, label: "Banking & fintech", href: "/solutions/banking-fintech" },
  { icon: Truck, label: "Logistics", href: "/solutions/logistics" },
  { icon: Building2, label: "Government & NGO", href: "/solutions/government-ngo" },
];

export default function HomePage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: siteConfig.name,
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          description: siteConfig.description,
          url: siteConfig.url,
          offers: { "@type": "Offer", priceCurrency: "BDT", description: "Pay per SMS segment. See pricing page." },
        }}
      />

      {/* ================= Hero ================= */}
      <section data-dark-hero className="mk-dark relative -mt-[4.5rem] overflow-hidden pt-[4.5rem]">
        <div aria-hidden className="mk-grid pointer-events-none absolute inset-0" />
        <FlowScene className="absolute inset-0" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-[var(--mk-ink-2)]" />

        <Container className="relative grid gap-14 pb-24 pt-14 md:pt-20 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:pb-32 [&>*]:min-w-0">
          <Reveal className="max-w-2xl">
            <Eyebrow dark>Bulk SMS · OTP · SMS API for Bangladesh</Eyebrow>
            <h1 className="mt-6 text-[2.75rem] font-semibold leading-[1.02] tracking-[-0.04em] text-balance sm:text-6xl lg:text-[4.5rem]">
              Reach every customer <span className="mk-text-flow">with one message.</span>
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-white/80">
              Campaigns, OTPs and alerts from one dashboard or a simple API. In Bangla or English, billed in BDT.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button asChild size="lg" className="mk-btn h-13 rounded-full px-7 text-base">
                <Link href="/register">
                  Start sending SMS <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-13 rounded-full border-white/20 bg-white/5 px-7 text-base text-white backdrop-blur hover:bg-white/10">
                <Link href="/pricing">See pricing</Link>
              </Button>
            </div>
            <ul className="mt-9 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/75">
              {["Pay per segment in BDT", "Bangla & English", "Live delivery reports"].map((x) => (
                <li key={x} className="flex items-center gap-2">
                  <Check className="size-4 text-[var(--mk-teal)]" aria-hidden />
                  {x}
                </li>
              ))}
            </ul>
          </Reveal>
          <Reveal delay={200}>
            <PhoneMock />
          </Reveal>
        </Container>
      </section>

      {/* ================= Industries marquee ================= */}
      <section aria-labelledby="trust-heading" className="border-b border-border py-10">
        <h2 id="trust-heading" className="text-center text-sm font-medium text-muted-foreground">
          Built for teams that talk to customers every day
        </h2>
        <div className="marquee mt-6 overflow-hidden">
          <ul className="marquee-track gap-3 pr-3">
            {[...industries, ...industries].map((i, k) => (
              <li key={k} aria-hidden={k >= industries.length || undefined}>
                <Link
                  href={i.href}
                  tabIndex={k >= industries.length ? -1 : undefined}
                  className="inline-flex items-center gap-2.5 whitespace-nowrap rounded-full border border-border bg-card px-5 py-2.5 text-sm font-medium shadow-xs transition-colors hover:border-primary/40 hover:text-primary"
                >
                  <i.icon className="size-4 text-muted-foreground" aria-hidden />
                  {i.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ================= Products bento ================= */}
      <Section labelledBy="products-heading">
        <SectionHeading id="products-heading" eyebrow="Products" title="One platform. Every kind of SMS." align="center" />
        <div className="mt-14 grid gap-4 lg:grid-cols-3 lg:grid-rows-2">
          <Reveal className="lg:col-span-2 lg:row-span-2">
            <Link href="/bulk-sms" className="group relative flex h-full min-h-[26rem] flex-col justify-end overflow-hidden rounded-3xl bg-[var(--mk-ink)] p-7 text-white md:p-9">
              <Image src={entrepreneur} alt="Shop owner in Dhaka reading an SMS on her phone" fill sizes="(min-width: 1024px) 66vw, 100vw" className="object-cover transition-transform duration-700 group-hover:scale-[1.04]" placeholder="blur" />
              <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[var(--mk-ink)] via-[var(--mk-ink)]/50 to-transparent" />
              <div className="relative max-w-md">
                <span className="grid size-11 place-items-center rounded-xl bg-white/15 backdrop-blur">
                  <Megaphone className="size-5" aria-hidden />
                </span>
                <h3 className="mt-5 text-3xl font-semibold tracking-tight">Bulk SMS campaigns</h3>
                <p className="mt-2 text-white/70">Pick an audience, write once, see the exact cost, then send now or schedule.</p>
                <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold transition-[gap] group-hover:gap-2.5">
                  Explore bulk SMS <ArrowRight className="size-4" aria-hidden />
                </span>
              </div>
            </Link>
          </Reveal>
          {[
            { icon: Zap, t: "OTP & alerts", b: "Codes and confirmations the moment your app needs them.", href: "/transactional-sms", tone: "from-[#4f6cff] to-[#3b82f6]" },
            { icon: Code2, t: "SMS API", b: "One REST call. Scoped keys, safe retries, signed webhooks.", href: "/sms-api", tone: "from-[#14b8a6] to-[#22d3a6]" },
          ].map((c, i) => (
            <Reveal key={c.t} delay={100 + i * 100}>
              <Spotlight className="group h-full rounded-3xl border border-border p-7 shadow-xs transition-shadow hover:shadow-lg">
                <span className={`grid size-11 place-items-center rounded-xl bg-gradient-to-br ${c.tone} text-white shadow-md`}>
                  <c.icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-5 text-xl font-semibold tracking-tight">{c.t}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{c.b}</p>
                <Link href={c.href} className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-primary after:absolute after:inset-0">
                  Learn more <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
                </Link>
              </Spotlight>
            </Reveal>
          ))}
        </div>
      </Section>

      {/* ================= Features ================= */}
      <Section tone="surface" labelledBy="features-heading">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <SectionHeading id="features-heading" eyebrow="Platform" title="Everything you need to send, track and grow." />
          <Reveal>
            <Button asChild variant="secondary" className="rounded-full">
              <Link href="/features">
                All features <ArrowRight />
              </Link>
            </Button>
          </Reveal>
        </div>
        <div className="mt-12">
          <FeatureGrid items={features} />
        </div>
      </Section>

      {/* ================= Your own panel (dark) ================= */}
      <Section tone="dark" labelledBy="panel-heading">
        <div aria-hidden className="mk-grid pointer-events-none absolute inset-0" />
        <div className="grid gap-14 lg:grid-cols-2 lg:items-center [&>*]:min-w-0">
          <div>
            <SectionHeading
              id="panel-heading"
              dark
              eyebrow="Your own SMS panel"
              title={<>Send to thousands. <span className="mk-text-flow">No code needed.</span></>}
              description="Every account gets a simple panel. Upload contacts, write your message and press send."
            />
            <ul className="mt-9 space-y-3">
              {[
                { icon: FileSpreadsheet, t: "Upload contacts from Excel or CSV" },
                { icon: MousePointerClick, t: "Send a campaign in a few clicks" },
                { icon: CalendarClock, t: "Schedule for later, in Dhaka time" },
                { icon: ListChecks, t: "Watch delivery update live" },
              ].map((x, i) => (
                <Reveal as="li" key={x.t} delay={i * 70} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[var(--mk-blue)] to-[var(--mk-teal)] text-white">
                    <x.icon className="size-5" aria-hidden />
                  </span>
                  <span className="text-base font-medium text-white">{x.t}</span>
                </Reveal>
              ))}
            </ul>
            <Reveal className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-4">
              <Button asChild size="lg" className="mk-btn h-12 rounded-full px-7 text-base">
                <Link href="/register">
                  Get your free panel <ArrowRight />
                </Link>
              </Button>
              <Link href="/sms-api" className="inline-flex items-center gap-1.5 text-base font-medium text-white/80 hover:text-white">
                <Code2 className="size-4" aria-hidden /> Developer? Use the API
              </Link>
            </Reveal>
          </div>
          <Reveal delay={150} className="relative">
            <div className="relative overflow-hidden rounded-3xl border border-white/10 shadow-2xl">
              <Image src={panel} alt="Business owner sending an SMS campaign from her laptop" sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[4/3] w-full object-cover" placeholder="blur" />
              <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[var(--mk-ink)]/70 via-transparent to-transparent" />
            </div>
            {/* Mini composer card */}
            <div aria-hidden className="chip-float absolute -bottom-8 left-4 right-4 rounded-2xl border border-border bg-card p-5 text-foreground shadow-2xl sm:left-auto sm:right-6 sm:w-80">
              <p className="text-sm font-semibold">New campaign</p>
              <ol className="mt-3 flex items-center gap-2 text-xs font-medium">
                {["Audience", "Message", "Send"].map((s, i) => (
                  <li key={s} className="flex items-center gap-2">
                    <span className={i < 2 ? "grid size-5 place-items-center rounded-full bg-success text-[10px] text-white" : "grid size-5 place-items-center rounded-full bg-primary text-[10px] text-white"}>
                      {i < 2 ? <Check className="size-3" strokeWidth={3} /> : 3}
                    </span>
                    {s}
                    {i < 2 && <span className="h-px w-4 bg-border" />}
                  </li>
                ))}
              </ol>
              <div className="mt-4 rounded-xl bg-muted p-3 text-sm text-foreground/80">Eid offer: 20% off this weekend…</div>
              <div className="mt-3 flex items-center justify-between text-sm">
                <span className="text-muted-foreground">2,450 contacts</span>
                <span className="rounded-full bg-gradient-to-r from-[var(--mk-blue)] to-[var(--mk-teal)] px-4 py-1.5 font-semibold text-white">Send now</span>
              </div>
            </div>
          </Reveal>
        </div>
      </Section>

      {/* ================= Cost transparency ================= */}
      <Section labelledBy="cost-heading">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr] lg:items-center [&>*]:min-w-0">
          <SectionHeading
            id="cost-heading"
            eyebrow="Transparent pricing"
            title="Know the cost before you hit send."
            description="Bangla and long messages use more segments. The composer shows encoding, segments and cost as you type. Try it."
          />
          <Reveal delay={120}>
            <SegmentPlayground />
          </Reveal>
        </div>
      </Section>

      {/* ================= Industries with photo ================= */}
      <Section tone="surface" labelledBy="ind-heading">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center [&>*]:min-w-0">
          <Reveal className="relative order-last lg:order-first">
            <div className="relative overflow-hidden rounded-3xl shadow-lg">
              <Image src={rider} alt="Delivery rider in Dhaka checking a delivery update SMS" sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[4/3] w-full object-cover" placeholder="blur" />
            </div>
            <div className="absolute -bottom-6 left-6 right-6 flex items-center gap-3 rounded-2xl border border-border bg-card/90 p-4 shadow-lg backdrop-blur-xl sm:left-auto sm:w-80" aria-hidden>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-success-soft text-success">
                <Truck className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold">Your parcel is out for delivery</p>
                <p className="text-xs text-muted-foreground">Example delivery update · Delivered</p>
              </div>
            </div>
          </Reveal>
          <div>
            <SectionHeading id="ind-heading" eyebrow="Solutions" title="Made for how Bangladesh does business." description="From shop orders to school notices, send the messages your customers rely on." />
            <ul className="mt-8 grid grid-cols-2 gap-3">
              {industries.map((i, k) => (
                <Reveal as="li" key={i.label} delay={(k % 2) * 60}>
                  <Link href={i.href} className="group flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5 text-sm font-medium shadow-xs transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md">
                    <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                      <i.icon className="size-4" aria-hidden />
                    </span>
                    {i.label}
                  </Link>
                </Reveal>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      {/* ================= White label ================= */}
      <Section labelledBy="wl-heading" className="overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -right-40 top-10 size-[32rem] rounded-full bg-[var(--mk-teal)]/10 blur-[120px]" />
        <div className="grid gap-14 lg:grid-cols-[1fr_1.1fr] lg:items-center [&>*]:min-w-0">
          <div>
            <SectionHeading
              id="wl-heading"
              eyebrow="White label for resellers"
              title={<>Run your own SMS brand. <span className="mk-text-flow">We power it.</span></>}
              description="Sell SMS under your name. Your customers see your brand, never ours."
            />
            <ul className="mt-9 grid gap-3 sm:grid-cols-2">
              {[
                { icon: Globe, t: "Your domain", b: "Use your own or let us buy one." },
                { icon: Palette, t: "Your logo & colour", b: "The whole panel in your brand." },
                { icon: Tags, t: "Your prices", b: "Set rates and keep the margin." },
                { icon: Users, t: "Your customers", b: "Sign-ups on your domain are yours." },
              ].map((x, i) => (
                <Reveal as="li" key={x.t} delay={i * 70}>
                  <Spotlight className="h-full rounded-2xl border border-border p-5 shadow-xs">
                    <x.icon className="size-6 text-primary" aria-hidden />
                    <h3 className="mt-3 text-base font-semibold">{x.t}</h3>
                    <p className="mt-1 text-[15px] text-muted-foreground">{x.b}</p>
                  </Spotlight>
                </Reveal>
              ))}
            </ul>
            <Reveal className="mt-9 flex flex-wrap gap-3">
              <Button asChild size="lg" className="mk-btn h-12 rounded-full px-7 text-base">
                <Link href="/register">
                  Launch your brand <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="secondary" className="h-12 rounded-full px-7 text-base">
                <Link href="/contact">Talk to sales</Link>
              </Button>
            </Reveal>
          </div>
          <Reveal delay={150} className="relative">
            <div className="overflow-hidden rounded-3xl shadow-xl">
              <Image src={reseller} alt="Agency founder running his own SMS brand" sizes="(min-width: 1024px) 55vw, 100vw" className="aspect-[4/3] w-full object-cover" placeholder="blur" />
            </div>
            {/* Branded panel mock: same product, the reseller's name and colour */}
            <div aria-hidden className="chip-float absolute -bottom-10 -left-4 w-[17rem] overflow-hidden rounded-2xl border border-border bg-card shadow-2xl sm:-left-10 sm:w-80">
              <div className="flex items-center gap-2 border-b border-border bg-muted px-3 py-2">
                <span className="size-2 rounded-full bg-border" />
                <span className="size-2 rounded-full bg-border" />
                <span className="ml-2 flex-1 truncate rounded-md bg-card px-2 py-0.5 text-xs text-muted-foreground">sms.yourbrand.com</span>
              </div>
              <div className="p-4">
                <div className="flex items-center gap-2">
                  <span className="grid size-8 place-items-center rounded-lg bg-[#e11d48] text-xs font-bold text-white">YB</span>
                  <span className="font-semibold">YourBrand SMS</span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg border border-border p-2.5">
                    <p className="text-muted-foreground">Customers</p>
                    <p className="mt-0.5 text-base font-semibold">128</p>
                  </div>
                  <div className="rounded-lg border border-border p-2.5">
                    <p className="text-muted-foreground">Sent today</p>
                    <p className="mt-0.5 text-base font-semibold">14,920</p>
                  </div>
                </div>
                <div className="mt-3 h-2 rounded-full bg-[#e11d48]/15">
                  <div className="h-full w-2/3 rounded-full bg-[#e11d48]" />
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </Section>

      {/* ================= How it works ================= */}
      <Section labelledBy="how-heading">
        <SectionHeading id="how-heading" eyebrow="Get started" title="From sign-up to first message." align="center" description="Most teams send a first test on day one. Branded sender IDs take longer because they need approval." />
        <div className="mt-14">
          <FlowSteps
            steps={[
              { title: "Create an account", body: "Register and verify your work email." },
              { title: "Add balance", body: "Top up your BDT wallet. VAT shown separately." },
              { title: "Pick a sender", body: "Shared number, or request a branded ID." },
              { title: "Send", body: "Launch a campaign or call the API." },
              { title: "Track", body: "Follow delivery per message and campaign." },
            ]}
          />
        </div>
        <Reveal className="mt-10 flex justify-center">
          <Button asChild size="lg" className="mk-btn h-12 rounded-full px-7">
            <Link href="/register">
              Create your account <ArrowRight />
            </Link>
          </Button>
        </Reveal>
      </Section>

      {/* ================= Responsible messaging + team photo ================= */}
      <Section tone="surface" labelledBy="compliance-heading">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.05fr] lg:items-center [&>*]:min-w-0">
          <div>
            <SectionHeading id="compliance-heading" eyebrow="Responsible messaging" title="Safeguards that protect your sender reputation." />
            <ul className="mt-9 grid gap-3 sm:grid-cols-2">
              {[
                { icon: MailX, t: "Opt-out handling", b: "Suppressed numbers are skipped for promotions." },
                { icon: ClipboardCheck, t: "Consent tracking", b: "Status and source recorded per contact." },
                { icon: ShieldCheck, t: "Campaign review", b: "Large or new sends can be reviewed first." },
                { icon: ScrollText, t: "Audit logs", b: "Sign-ins, keys, sends and admin actions." },
              ].map((x, i) => (
                <Reveal as="li" key={x.t} delay={i * 70} className="rounded-2xl border border-border bg-card p-5 shadow-xs">
                  <x.icon className="size-5 text-primary" aria-hidden />
                  <h3 className="mt-3 text-[15px] font-semibold">{x.t}</h3>
                  <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">{x.b}</p>
                </Reveal>
              ))}
            </ul>
          </div>
          <Reveal delay={120} className="relative">
            <div className="overflow-hidden rounded-3xl shadow-lg">
              <Image src={team} alt="Marketing team in Dhaka celebrating a campaign" sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[4/3] w-full object-cover" placeholder="blur" />
            </div>
            <div className="absolute -left-4 top-8 hidden rounded-2xl border border-border bg-card/90 p-4 shadow-lg backdrop-blur-xl sm:block" aria-hidden>
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <BarChart3 className="size-4 text-primary" /> Campaign report
              </p>
              <div className="mt-3 flex h-14 items-end gap-1.5">
                {[40, 65, 50, 80, 70, 95, 85].map((h, i) => (
                  <span key={i} className="w-3 rounded-sm bg-gradient-to-t from-[var(--mk-blue)] to-[var(--mk-teal)]" style={{ height: `${h}%` }} />
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </Section>

      {/* ================= FAQ ================= */}
      <Section labelledBy="faq-heading" className="pb-4 md:pb-6">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <div>
            <SectionHeading id="faq-heading" eyebrow="FAQ" title="Questions, answered." />
            <Reveal className="mt-4 text-muted-foreground">
              More on the{" "}
              <Link href="/faq" className="font-medium text-primary hover:underline">
                FAQ page
              </Link>{" "}
              or{" "}
              <Link href="/contact" className="font-medium text-primary hover:underline">
                talk to us
              </Link>
              .
            </Reveal>
          </div>
          <Reveal delay={100}>
            <FaqList items={[faqs.general[0], faqs.general[1], faqs.delivery[0], faqs.compliance[0], faqs.general[3]]} />
          </Reveal>
        </div>
      </Section>

      <CtaBand
        title="Send your first message today."
        description="Create an account, add balance, and go live from the dashboard or the API."
        primary={{ label: "Start sending SMS", href: "/register" }}
        secondary={{ label: "Talk to sales", href: "/contact" }}
      />
    </>
  );
}
