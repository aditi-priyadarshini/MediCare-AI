import type { Metadata } from "next";
import { Contact, LegalPage, LegalSection } from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service" updated="24 December 2026">
      <LegalSection title="What MediCare AI is">
        <p>A tool to keep your medicines, records and appointments in order and to remind you. It is not a medical device, a doctor, a pharmacy or an emergency service.</p>
      </LegalSection>
      <LegalSection title="What it cannot do">
        <ul>
          <li>It cannot tell you that a medicine, or taking two together, is safe. Safety checks quote official sources, and those do not cover everything.</li>
          <li>It cannot confirm that a medicine pack is genuine.</li>
          <li>Reminders can come late or not at all, for example when your phone saves battery or has no connection. Do not depend on them alone for a medicine you must not miss.</li>
          <li>Answers marked as AI can be wrong.</li>
          <li>Entries for pharmacies, hospitals and doctors come from other sources and can be out of date. Being listed is not a recommendation.</li>
        </ul>
        <p className="font-semibold">Ask a doctor or pharmacist before you start, stop or change a medicine. In an emergency, call 112.</p>
      </LegalSection>
      <LegalSection title="Your account">
        <ul>
          <li>You must be 18 or over.</li>
          <li>Enter information about yourself, or about somebody who has allowed you to.</li>
          <li>Keep your password to yourself. Tell us if you think somebody else has used your account.</li>
          <li>Do not try to break into the service, overload it, or use it to harm others. We can close an account that does.</li>
        </ul>
      </LegalSection>
      <LegalSection title="Your data">
        <p>What you enter stays yours. The privacy policy says how it is handled. You can take a copy with you and delete your account at any time.</p>
      </LegalSection>
      <LegalSection title="Availability">
        <p>We try to keep the service running, but it can be interrupted. Keep your own copies of important documents.</p>
      </LegalSection>
      <LegalSection title="Questions">
        <p>For anything about these terms, <Contact />.</p>
      </LegalSection>
    </LegalPage>
  );
}
