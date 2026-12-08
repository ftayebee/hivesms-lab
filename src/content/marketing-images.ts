import type { StaticImageData } from "next/image";
import entrepreneur from "../../public/images/marketing/smsflow-entrepreneur.webp";
import developer from "../../public/images/marketing/smsflow-developer.webp";
import rider from "../../public/images/marketing/smsflow-rider.webp";
import team from "../../public/images/marketing/smsflow-team.webp";
import panel from "../../public/images/marketing/smsflow-panel.webp";
import reseller from "../../public/images/marketing/smsflow-reseller.webp";
import otp from "../../public/images/marketing/smsflow-otp.webp";
import eid from "../../public/images/marketing/smsflow-eid.webp";
import education from "../../public/images/marketing/smsflow-education.webp";
import healthcare from "../../public/images/marketing/smsflow-healthcare.webp";
import support from "../../public/images/marketing/smsflow-support.webp";

/** Marketing photography (generated, illustrative). Alt text describes what is shown. */
export const img = {
  entrepreneur: { src: entrepreneur, alt: "Shop owner in Dhaka reading an SMS on her phone" },
  developer: { src: developer, alt: "Developer in a Dhaka office testing SMS verification codes" },
  rider: { src: rider, alt: "Delivery rider in Dhaka checking a delivery update SMS" },
  team: { src: team, alt: "Marketing team in Dhaka celebrating a campaign" },
  panel: { src: panel, alt: "Business owner sending an SMS campaign from her laptop" },
  reseller: { src: reseller, alt: "Agency founder running his own SMS brand" },
  otp: { src: otp, alt: "Phone showing a one-time passcode login" },
  eid: { src: eid, alt: "Shopper smiling at an Eid offer SMS" },
  education: { src: education, alt: "Parent reading a school notice SMS at the school gate" },
  healthcare: { src: healthcare, alt: "Doctor in a clinic with a patient appointment reminder" },
  support: { src: support, alt: "Friendly support agent ready to help" },
} satisfies Record<string, { src: StaticImageData; alt: string }>;

/** Photo per industry page. */
export const solutionImage: Record<string, keyof typeof img> = {
  ecommerce: "entrepreneur",
  education: "education",
  healthcare: "healthcare",
  "banking-fintech": "otp",
  retail: "eid",
  logistics: "rider",
  "government-ngo": "team",
  software: "developer",
};
