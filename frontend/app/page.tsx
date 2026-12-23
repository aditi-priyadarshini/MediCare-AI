import { Landing } from "@/components/landing/Landing";
import { NativeStart } from "@/components/native/NativeStart";
import { IS_NATIVE } from "@/lib/platform";

export const metadata = {
  title: { absolute: "MediCare AI: medicines, reports and care in one place" },
  description: "Keep your medicines, lab reports and care contacts together, check medicines against sourced rules, and share a summary only when you choose.",
};

export default function Home() {
  return IS_NATIVE ? <NativeStart /> : <Landing />;
}
