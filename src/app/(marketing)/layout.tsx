import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { TooltipProvider } from "@/components/ui/menu";
import { Announcement } from "@/components/marketing/announcement";
import { JsonLd } from "@/components/marketing/blocks";
import { organizationJsonLd, websiteJsonLd } from "@/lib/seo";
import { SupportChat } from "@/components/shared/support-chat";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <TooltipProvider>
      <JsonLd data={organizationJsonLd()} />
      <JsonLd data={websiteJsonLd()} />
      <div className="relative flex min-h-dvh flex-col">
        <Announcement />
        <SiteHeader />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter />
      </div>
      <SupportChat />
    </TooltipProvider>
  );
}
