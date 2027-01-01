import { og } from "@/lib/site";
import { LegalDoc } from "@/components/legal-doc";
import { TERMS } from "@/lib/legal";
export const metadata = { title: "Terms of use", alternates: { canonical: "/terms" }, openGraph: og("/terms") };
export default function Terms() {
  return <LegalDoc title="Terms of use" lead="The agreement between you and Quorvane: what the service does, what you are responsible for, and how plans and cancellation work." sections={TERMS} />;
}
