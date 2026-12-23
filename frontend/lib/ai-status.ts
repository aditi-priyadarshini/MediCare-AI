"use client";

import { api } from "@/lib/api-client";
import { useAsync } from "@/lib/hooks";
import type { AssistantStatus } from "@/lib/types";

/**
 * Whether this server has an AI model connected. `null` while that is unknown (loading or the call
 * failed): pages then neither offer AI tools nor claim that answers come from AI.
 */
export function useAiConnected(): boolean | null {
  const status = useAsync(() => api<AssistantStatus>("/assistant/status"), []);
  return status.data ? status.data.mode === "llm" : null;
}
