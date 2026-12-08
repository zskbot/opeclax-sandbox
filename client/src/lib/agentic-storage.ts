export type AgenticWorkspaceSnapshot = {
  agents: Array<{ id: string; name: string; role: string; tools: string[]; enabled: boolean }>;
  workflows: Array<{ id: string; name: string; description: string; steps: Array<{ id: string; name: string; agentId: string; kind: "plan" | "execute" | "review"; instruction: string }>; updatedAt: string }>;
  runs: Array<{ id: string; workflowId: string; workflowName: string; status: "completed" | "failed" | "cancelled"; startedAt: string; durationMs: number; events: Array<{ id: string; at: string; level: "info" | "success" | "warning"; message: string }> }>;
};

export const AGENTIC_API_BASE = "https://opeclax-agentic-preview-api.websandbox-autobot-staging.workers.dev";
export const AGENTIC_ACCESS_URL = `${AGENTIC_API_BASE}/preview`;

export async function loadSharedWorkspace(): Promise<AgenticWorkspaceSnapshot | null> {
  const response = await fetch(`${AGENTIC_API_BASE}/api/agentic/records?type=workspace&limit=1`, {
    credentials: "include",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Shared storage HTTP ${response.status}`);
  const result = await response.json() as { records?: Array<{ payload?: AgenticWorkspaceSnapshot }> };
  return result.records?.[0]?.payload ?? null;
}

export async function saveSharedWorkspace(snapshot: AgenticWorkspaceSnapshot): Promise<void> {
  const response = await fetch(`${AGENTIC_API_BASE}/api/agentic/records`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "workspace", name: "default", payload: snapshot }),
  });
  if (!response.ok) throw new Error(`Shared storage write HTTP ${response.status}`);
}
