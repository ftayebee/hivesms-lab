import { CheckCheck, ShieldCheck, Signal, Wifi } from "lucide-react";

/**
 * Hero phone: three example messages arrive one after another (CSS only), with floating
 * delivery-report chips. Everything here is an illustration, not customer data.
 */
const messages = [
  { from: "YourBrand", time: "now", body: "Your OTP is 482 913. It expires in 5 minutes. Do not share it.", tag: "OTP" },
  { from: "YourShop", time: "1m", body: "আপনার অর্ডার #10482 পাঠানো হয়েছে। আজ সন্ধ্যার মধ্যে পৌঁছে যাবে। ধন্যবাদ!", tag: "বাংলা", bn: true },
  { from: "YourBrand", time: "3m", body: "Eid offer: 20% off everything this weekend. Reply STOP to opt out.", tag: "Promo" },
];

export function PhoneMock() {
  return (
    <div className="relative mx-auto w-[17.5rem] sm:w-[19rem]" role="img" aria-label="Phone receiving example SMS messages: a one-time password, a Bangla order update and an opted-in offer">
      {/* Glow */}
      <div aria-hidden className="absolute -inset-10 -z-10 rounded-full bg-[radial-gradient(closest-side,rgba(45,212,191,0.35),rgba(79,108,255,0.18)_55%,transparent)] blur-2xl" />

      <div aria-hidden className="phone-float relative rounded-[2.6rem] border border-white/15 bg-gradient-to-b from-white/[0.14] to-white/[0.04] p-2.5 shadow-[0_40px_120px_-30px_rgba(10,20,80,0.9)] backdrop-blur-xl">
        <div className="relative overflow-hidden rounded-[2.1rem] bg-[#0b1230]">
          <div className="flex items-center justify-between px-6 pb-2 pt-3 text-[11px] font-medium text-white/80">
            <span className="tabular">9:41</span>
            <span className="absolute left-1/2 top-2 h-5 w-20 -translate-x-1/2 rounded-full bg-black" />
            <span className="flex items-center gap-1">
              <Signal className="size-3" />
              <Wifi className="size-3" />
              <span className="ml-0.5 h-2.5 w-5 rounded-[3px] border border-white/60 p-px">
                <span className="block h-full w-3/4 rounded-[1px] bg-white/80" />
              </span>
            </span>
          </div>
          <p className="px-5 pt-3 text-[11px] font-medium uppercase tracking-[0.14em] text-white/55">Messages</p>
          <ul className="space-y-2.5 px-3 pb-6 pt-3">
            {messages.map((m, i) => (
              <li key={i} className="sms-in rounded-2xl border border-white/10 bg-white/[0.07] p-3 backdrop-blur" style={{ "--i": i } as React.CSSProperties}>
                <div className="flex items-center gap-2">
                  <span className="grid size-7 place-items-center rounded-full bg-gradient-to-br from-[#4f6cff] to-[#22d3a6] text-[10px] font-bold text-white">
                    {m.from.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="text-[12px] font-semibold text-white">{m.from}</span>
                  <span className="rounded-full bg-white/10 px-1.5 py-px text-[9px] font-medium text-teal-200">{m.tag}</span>
                  <span className="ml-auto text-[10px] text-white/55">{m.time}</span>
                </div>
                <p className={`mt-1.5 text-[12px] leading-relaxed text-white/80 ${m.bn ? "font-bangla" : ""}`}>{m.body}</p>
              </li>
            ))}
          </ul>
          <div className="mx-auto mb-2 h-1 w-24 rounded-full bg-white/30" />
        </div>
      </div>

      {/* Floating chips */}
      <div aria-hidden className="chip-float absolute -left-14 top-24 hidden items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-white shadow-xl backdrop-blur-xl sm:flex">
        <span className="grid size-7 place-items-center rounded-lg bg-emerald-400/20 text-emerald-300">
          <CheckCheck className="size-4" />
        </span>
        <span>
          <span className="block text-[11px] text-white/75">Status</span>
          <span className="block text-[13px] font-semibold">Delivered</span>
        </span>
      </div>
      <div aria-hidden className="chip-float absolute -right-12 bottom-24 hidden items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-white shadow-xl backdrop-blur-xl [animation-delay:-3s] sm:flex">
        <span className="grid size-7 place-items-center rounded-lg bg-indigo-400/20 text-indigo-200">
          <ShieldCheck className="size-4" />
        </span>
        <span>
          <span className="block text-[11px] text-white/75">Webhook</span>
          <span className="block text-[13px] font-semibold">Signed · HMAC</span>
        </span>
      </div>
    </div>
  );
}
