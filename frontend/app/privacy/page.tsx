import type { Metadata } from "next";
import { Contact, LegalPage, LegalSection } from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="25 December 2026">
      <p>This page says what MediCare AI stores about you, who can see it, and how you get rid of it. MediCare AI shows no advertising and does not sell your data.</p>
      <LegalSection title="What we store">
        <ul>
          <li>Your account: email address, name, and your password in a form that cannot be turned back into the password.</li>
          <li>What you enter: medicines, doses, health conditions, allergies, readings, lab results, records and the files you upload, emergency contacts, appointments and notes.</li>
          <li>Security entries: when and from which network address you signed in, which devices are signed in, and what you agreed to.</li>
        </ul>
        <p>You decide what to enter. Most fields can be left empty.</p>
      </LegalSection>
      <LegalSection title="What we use it for">
        <p>Only to run the app for you: to show your information, remind you, check your medicines against each other, and share what you choose to share.</p>
      </LegalSection>
      <LegalSection title="Who can see it">
        <ul>
          <li>You.</li>
          <li>People you share with, for as long as you allow it. You can see when they looked, and you can stop it at any time.</li>
          <li>Administrators do not see your health data in the app. They can see your email address, and feedback you send them.</li>
          <li>The people who run the server have technical access to it, as with any online service.</li>
        </ul>
      </LegalSection>
      <LegalSection title="What leaves our server">
        <ul>
          <li>Emails to you go through an email provider. You choose in Settings which reminders are emailed.</li>
          <li>If you allow notifications in the Android app, they are delivered through Google.</li>
          <li>AI features are off unless you agree to them. When you use one, the parts of your record it needs are sent to an AI company. The app names the company and tells you what was used.</li>
          <li>If you dictate, your browser or phone may send the sound to its maker to turn it into text. We do not store sound.</li>
          <li>Your location is used once for a “near me” search on our own server. It is not stored.</li>
          <li>The feedback form and the launch list on our front page are optional. What you type there is saved in a Google Sheet that our team can read. It is not linked to your account.</li>
          <li>The code on a medicine pack is read on your device. The picture is not sent to us.</li>
        </ul>
      </LegalSection>
      <LegalSection title="How long we keep it">
        <p>As long as you have an account. An entry you remove is hidden from you and marked as entered in error, so that a medical history is not changed without a trace. Deleting the account erases such entries too. Backup copies are removed within 30 days.</p>
      </LegalSection>
      <LegalSection title="Your choices">
        <ul>
          <li>Get a copy of your data: Settings, “Sign-in and security”.</li>
          <li>Correct it: in the app, at any time.</li>
          <li>Withdraw a consent: Settings, “Privacy and consent”.</li>
          <li>Delete everything: Settings, “Delete my account”.</li>
        </ul>
        <p>For a question or a complaint, <Contact />.</p>
      </LegalSection>
      <LegalSection title="Children">
        <p>MediCare AI is for people aged 18 or over.</p>
      </LegalSection>
      <LegalSection title="Changes">
        <p>If we change how your data is used, the app asks you again before the change applies to you.</p>
      </LegalSection>
    </LegalPage>
  );
}
