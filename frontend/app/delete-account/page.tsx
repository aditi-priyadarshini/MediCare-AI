import type { Metadata } from "next";
import { Contact, LegalPage, LegalSection } from "@/components/legal/LegalPage";
import { LinkButton } from "@/components/ui/LinkButton";

export const metadata: Metadata = { title: "Delete your account" };

/** Public, as app stores require: it must work for someone who no longer has the app. */
export default function DeleteAccountPage() {
  return (
    <LegalPage title="Delete your MediCare AI account" updated="24 December 2026">
      <LegalSection title="Do it yourself, here or in the app">
        <ul>
          <li>Sign in and open Settings.</li>
          <li>Go to “Sign-in and security” and choose “Delete my account”.</li>
          <li>Enter your password and confirm.</li>
        </ul>
        <LinkButton href="/settings#delete-account">Sign in and go to Settings</LinkButton>
        <p>Forgotten your password? Reset it on the sign-in page first. If you cannot sign in at all, <Contact /> from the address of your account.</p>
      </LegalSection>
      <LegalSection title="What is deleted">
        <p>Everything you entered and the files you uploaded, at once: medicines, doses, records, lab results, readings, profile, contacts, appointments, chats, shares, devices and your email address. Backup copies are removed within 30 days.</p>
      </LegalSection>
      <LegalSection title="What is kept">
        <p>Security entries, the record of what you agreed to, and the record of who opened data shared through the family feature. They contain no name, email address or health data. Security entries can contain the network address you signed in from.</p>
      </LegalSection>
    </LegalPage>
  );
}
