import { og } from "@/lib/site";
import { LegalDoc } from "@/components/legal-doc";
import { RISK } from "@/lib/legal";
export const metadata = { title: "Risk disclaimer", alternates: { canonical: "/risk" }, openGraph: og("/risk") };
export default function Risk() {
  return <LegalDoc title="Risk disclaimer" lead="Please read this before you use Testnet or Live mode. Trading crypto futures can lose you money quickly." sections={RISK} />;
}
