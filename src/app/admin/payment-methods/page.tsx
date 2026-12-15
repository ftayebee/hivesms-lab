import { notFound } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/states";
import { requirePlatform } from "@/lib/auth/session";
import { laravelPage } from "@/lib/laravel-api";
import { laravelEnabled } from "@/lib/laravel/flags";
import { adminMethods, methodCatalog } from "@/features/manual-topups/laravel";
import { PaymentMethodsManager } from "@/features/manual-topups/components/method-editor";

export const metadata = { title: "Payment methods" };

/** Payment methods (docs/22, docs/26): receiving accounts and online gateways. Password-confirmed, audited. */
export default async function PaymentMethodsPage() {
  if (!laravelEnabled("manualTopups")) notFound();
  await requirePlatform("admin:settings:manage");
  const [methods, catalog] = await laravelPage(() => Promise.all([adminMethods(), methodCatalog()]));
  return (
    <>
      <PageHeader
        title="Payment methods"
        description="Receiving accounts for manual top-ups (bKash, Nagad, Rocket, bank) and online payment gateways (Stripe, SSLCommerz, EPS, bKash and Nagad gateways, aamarPay, ShurjoPay). Each type asks for exactly the details that gateway needs. Gateway secrets are stored encrypted and never shown again. Changes are audited."
      />
      <Card>
        <CardContent className="pt-5">
          <PaymentMethodsManager methods={methods} catalog={catalog} />
        </CardContent>
      </Card>
    </>
  );
}
