/**
 * WebMCP (https://webmachinelearning.github.io/webmcp/): lets an AI agent in
 * the user's own browser use this page. Tools run inside the page, so a note
 * is readable only after the user has unlocked it here, and the password never
 * goes anywhere.
 */
export interface WebMcpResult {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

export interface WebMcpTool {
  name: string;
  title?: string;
  description: string;
  inputSchema: object;
  annotations?: { readOnlyHint?: boolean; untrustedContentHint?: boolean };
  execute: (input: Record<string, unknown>) => Promise<WebMcpResult>;
}

interface ModelContext {
  registerTool(
    tool: WebMcpTool,
    options?: { signal?: AbortSignal },
  ): Promise<void> | void;
}

function modelContext(): ModelContext | null {
  // The spec puts the API on document; older Chrome builds used navigator.
  const candidates = [
    (document as Document & { modelContext?: ModelContext }).modelContext,
    (navigator as Navigator & { modelContext?: ModelContext }).modelContext,
  ];
  return (
    candidates.find((context) => typeof context?.registerTool === 'function') ??
    null
  );
}

export function textResult(text: string, isError = false): WebMcpResult {
  return { content: [{ type: 'text', text }], ...(isError && { isError }) };
}

/** Register tools until `signal` aborts. Does nothing without WebMCP. */
export function registerWebMcpTools(tools: WebMcpTool[], signal: AbortSignal) {
  const context = modelContext();
  if (!context) return;
  for (const tool of tools) {
    Promise.resolve()
      .then(() => context.registerTool(tool, { signal }))
      .catch(() => {
        // Registration is optional: the page works the same without an agent.
      });
  }
}
