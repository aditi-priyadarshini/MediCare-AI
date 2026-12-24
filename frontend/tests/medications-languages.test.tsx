import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AlertsCard } from "@/components/medications/AlertsCard";
import { DosesCard } from "@/components/medications/DosesCard";
import { MedicationsCard } from "@/components/medications/MedicationsCard";
import { ToastProvider } from "@/components/ui/Toast";
import { DICTIONARIES, I18nProvider } from "@/lib/i18n";
import { en } from "@/lib/i18n/en";
import type { AsyncState } from "@/lib/hooks";
import type { Dose, MedAlert, Medication, Page } from "@/lib/types";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: () => {} }), usePathname: () => "/medications" }));
vi.mock("@/lib/profile-context", () => ({ useProfile: () => ({ profile: { timezone: "Asia/Kolkata", accessibility_preferences: { voice_enabled: false } } }) }));

const loaded = <T,>(data: T) => ({ data, error: null, loading: false, reload: async () => {} }) as unknown as AsyncState<T>;
const page = <T,>(items: T[]) => loaded({ items, total: items.length, limit: 100, offset: 0 } as Page<T>);
const med = { id: "m1", display_name: "METFORMIN", strength_text: null, form: null, dose_text: null, status: "active", basis: "prescribed", as_needed: false, verification_status: "patient_reported" } as unknown as Medication;
const now = Date.now();
const dose = (id: string, status: Dose["status"], at: number) =>
  ({ id, medication_id: "m1", schedule_id: "s", medication_name: "METFORMIN", dose_text: null, scheduled_at: new Date(at).toISOString(), status, overdue: false, taken_at: status === "taken" ? new Date(at).toISOString() : null }) as unknown as Dose;
const alerts: MedAlert[] = [{ kind: "refill_soon", medication_id: "m1", medication_name: "METFORMIN", supply_id: "x", lot_number: null, expiry_date: null, days_left: 4, remaining: 8 } as MedAlert];

describe.each(["hi", "or"] as const)("medicines page in %s", (language) => {
  it("shows no English words apart from names", () => {
    const doses = page([dose("a", "taken", now - 3_600_000), dose("b", "pending", now + 3_600_000), dose("c", "skipped", now - 7_200_000)]);
    const { container } = render(
      <I18nProvider language={language}>
        <ToastProvider>
          <DosesCard list={doses} meds={page([med])} onChange={() => {}} />
          <AlertsCard alerts={loaded(alerts)} />
          <MedicationsCard meds={page([med])} doses={doses} alerts={loaded(alerts)} onChange={() => {}} onAdd={() => {}} />
        </ToastProvider>
      </I18nProvider>,
    );
    const texts = [container.textContent ?? "", ...[...container.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")!)].join(" ");
    // Still English, known: the badge that says where an entry came from.
    const words = texts.replace(/METFORMIN|MediCare AI|Patient reported/g, "").match(/[A-Za-z]{3,}/g);
    expect(words).toBeNull();
    expect(screen.getByText(DICTIONARIES[language]["med.doses.title"]!)).toBeInTheDocument();
  });

  it("translates every text and keeps its placeholders", () => {
    for (const key of Object.keys(en).filter((k) => k.startsWith("med.")) as Array<keyof typeof en>) {
      const own = DICTIONARIES[language][key];
      expect(own, key).toBeTruthy();
      expect((own!.match(/\{\w+\}/g) ?? []).sort(), key).toEqual((en[key].match(/\{\w+\}/g) ?? []).sort());
    }
  });
});
