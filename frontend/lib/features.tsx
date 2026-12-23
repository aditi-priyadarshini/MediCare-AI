"use client";

import { createContext, useContext } from "react";
import { api } from "@/lib/api-client";
import { useAsync } from "@/lib/hooks";

/** Features the server can switch off (backend app/core/features.py). */
export type Feature = "timeline" | "data_export" | "search" | "documents" | "family" | "analytics" | "preparation" | "visits";
export type Features = Partial<Record<Feature, boolean>>;

const FeaturesContext = createContext<Features>({});

/** Asks once per visit. Until the answer arrives, or when it fails, every feature counts as off. */
export function FeaturesProvider({ children }: { children: React.ReactNode }) {
  const state = useAsync(() => api<{ features: Features }>("/meta/features"), []);
  return <FeaturesContext.Provider value={state.data?.features ?? {}}>{children}</FeaturesContext.Provider>;
}

export const useFeatures = () => useContext(FeaturesContext);
