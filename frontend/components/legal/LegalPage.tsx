import Link from "next/link";
import { Logo } from "@/components/brand";

/** Set when the site is built. Without it the pages point to the emails the app sends. */
const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

export function Contact() {
  return CONTACT ? (
    <>write to <a href={`mailto:${CONTACT}`} className="font-medium text-teal-700 underline">{CONTACT}</a></>
  ) : (
    <>reply to any email you received from MediCare AI</>
  );
}

export function LegalSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-h3 text-navy-900">{title}</h2>
      {children}
    </section>
  );
}

/** Public pages that must open without an account: privacy, terms, account deletion. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-screen max-w-3xl px-4 pb-16 pt-6 sm:px-8">
      <header className="flex items-center justify-between">
        <Link href="/" aria-label="MediCare AI, home"><Logo /></Link>
      </header>
      <main className="mt-8 space-y-8 text-base leading-relaxed text-ink [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5">
        <div>
          <h1 className="text-h1 text-navy-900">{title}</h1>
          <p className="mt-1 text-sm text-ink-soft">Last changed on {updated}</p>
        </div>
        {children}
        <nav aria-label="Policies" className="flex flex-wrap gap-x-6 border-t border-line pt-4 text-sm font-medium text-teal-700">
          <Link href="/privacy" className="inline-flex min-h-control items-center underline">Privacy</Link>
          <Link href="/terms" className="inline-flex min-h-control items-center underline">Terms</Link>
          <Link href="/delete-account" className="inline-flex min-h-control items-center underline">Delete your account</Link>
        </nav>
      </main>
    </div>
  );
}
