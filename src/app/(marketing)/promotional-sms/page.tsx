import { Clock, MailX, ShieldCheck, Tags, UserCheck, Languages } from "lucide-react";
import { CheckList, CtaBand, FaqList, FeatureGrid, JsonLd, PageHero, Section, SectionHeading } from "@/components/marketing/blocks";
import { Alert } from "@/components/ui/misc";
import { AnswerBox, PromoStrip } from "@/components/marketing/promo";
import { img } from "@/content/marketing-images";
import { breadcrumbJsonLd, pageMetadata, serviceJsonLd } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Promotional SMS marketing in Bangladesh",
  description: "Run promotional SMS campaigns to opted-in customers in Bangladesh with consent tracking, automatic opt-out filtering, quiet hours and campaign review.",
  path: "/promotional-sms",
});

export default function PromotionalPage() {
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Promotional SMS", path: "/promotional-sms" }])} />
      <JsonLd data={serviceJsonLd({ name: "Promotional SMS marketing in Bangladesh", serviceType: "SMS marketing", description: metadata.description as string, path: "/promotional-sms" })} />
      <PageHero
        eyebrow="Promotional SMS"
        title="Promotions your customers asked to receive"
        description="Eid offers, flash sales and new arrivals, sent to customers who opted in."
        primary={{ label: "Start a promotion", href: "/register" }}
        secondary={{ label: "See pricing", href: "/pricing" }}
        image={img.eid}
      />

      <PromoStrip cta={{ label: "Start a promotion", href: "/register" }} />

      <AnswerBox
        id="answer-h"
        question="What is promotional SMS?"
        answer="Promotional SMS is a marketing message, like an offer or a new-arrival alert, sent to customers who agreed to hear from you. It drives sales fast because almost everyone reads their SMS."
        facts={["Segment by group and tag", "Opt-outs handled automatically", "Quiet hours respected", "Track every delivery"]}
      />


      <Section labelledBy="rules-h">
        <div className="grid gap-12 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <SectionHeading id="rules-h" title="Promotional messages have extra rules" description="The platform enforces these for you, matched to current operator rules." />
            <CheckList
              className="mt-8"
              items={[
                "Send only to contacts who gave consent, and record where it came from.",
                "Every promotional campaign skips numbers on your suppression list.",
                "Sending is blocked during configured quiet hours (Asia/Dhaka).",
                "Campaigns can require review before they go out.",
                "Include a way to opt out, for example \"Reply STOP to opt out\".",
              ]}
            />
          </div>
          <Alert tone="warning" title="Your responsibility as a sender" className="h-fit">
            You are responsible for having permission to message your recipients and for the content you send. Accounts that send unsolicited, misleading or fraudulent messages are suspended. See the Terms and Conditions.
          </Alert>
        </div>
      </Section>

      <Section tone="surface" labelledBy="feat-h">
        <SectionHeading id="feat-h" title="Tools for responsible promotions" />
        <div className="mt-10">
          <FeatureGrid
            items={[
              { icon: UserCheck, title: "Consent status", body: "Mark each contact as opted in, unknown or opted out, with the source and date." },
              { icon: MailX, title: "Suppression list", body: "Opt-outs from STOP replies (where supported), imports and manual entries." },
              { icon: Clock, title: "Quiet hours", body: "Promotional sends are held outside the allowed window." },
              { icon: Tags, title: "Segmentation", body: "Target groups and tags instead of your whole list." },
              { icon: ShieldCheck, title: "Campaign review", body: "Large or new-account campaigns are reviewed before sending." },
              { icon: Languages, title: "Bangla copy", body: "Write offers in Bangla with accurate segment counts." },
            ]}
          />
        </div>
      </Section>

      <Section labelledBy="faq-h">
        <SectionHeading id="faq-h" title="Promotional SMS questions" />
        <div className="mt-8 max-w-3xl">
          <FaqList
            items={[
              { q: "Can I buy a list of numbers and send promotions?", a: "No. Messaging purchased or scraped lists is prohibited on this platform. Use contacts who opted in to hear from your business." },
              { q: "Why was my campaign skipped for some contacts?", a: "Promotional campaigns skip contacts marked as opted out, numbers on your suppression list, numbers blocked platform-wide, and invalid numbers. The campaign report lists the counts." },
              { q: "Is a masking sender ID required for promotions?", a: "Not by the platform. Operator and regulatory rules for promotional sender IDs can change, so check with support before planning a large promotion." },
            ]}
          />
        </div>
      </Section>

      <CtaBand title="Plan your next promotion" description="Import opted-in contacts, pick a segment and schedule your campaign." primary={{ label: "Get started", href: "/register" }} secondary={{ label: "See pricing", href: "/pricing" }} />
    </>
  );
}
