import { Landing } from "@/components/landing/Landing";

export const metadata = {
  title: { absolute: "MediCare AI: medicines, reports and care in one place" },
  description: "Keep your medicines, lab reports and care contacts together, check medicines against sourced rules, and share a summary only when you choose.",
};

export default function Home() {
  return <Landing />;
}
