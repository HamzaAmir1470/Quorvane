import { og } from "@/lib/site";
import { LegalDoc } from "@/components/legal-doc";
import { PRIVACY } from "@/lib/legal";
export const metadata = { title: "Privacy notice", alternates: { canonical: "/privacy" }, openGraph: og("/privacy") };
export default function Privacy() {
  return <LegalDoc title="Privacy notice" lead="What personal data Quorvane keeps, why, who else sees it, and how to ask for a copy or deletion." sections={PRIVACY} />;
}
