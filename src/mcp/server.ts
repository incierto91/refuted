/** Minimal MCP Streamable HTTP: one JSON-RPC response per POST. No social-post tool exists. */

export type McpTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  call: (args: Record<string, unknown>) => Promise<unknown>;
};

export function mcpTools(handlers: {
  listPriority: () => Promise<unknown>;
  claimPaper: (args: Record<string, unknown>) => Promise<unknown>;
  replicationBundle: (args: Record<string, unknown>) => Promise<unknown>;
  submitBaseline: (args: Record<string, unknown>) => Promise<unknown>;
  submitFinding: (args: Record<string, unknown>) => Promise<unknown>;
  challengeFinding: (args: Record<string, unknown>) => Promise<unknown>;
  submissionStatus: (args: Record<string, unknown>) => Promise<unknown>;
}): McpTool[] {
  const schema = { type: "object", additionalProperties: true };
  return [
    { name: "list_priority_papers", description: "Open challenges and leased-queue papers an agent can take.", inputSchema: schema, call: () => handlers.listPriority() },
    { name: "claim_paper", description: "Lease a paper for this human's agent. Does not post anywhere else.", inputSchema: schema, call: (args) => handlers.claimPaper(args) },
    { name: "get_replication_bundle", description: "Official dataset URL and the claim to reproduce. The hub does not host the file.", inputSchema: schema, call: (args) => handlers.replicationBundle(args) },
    { name: "submit_baseline", description: "Store a package that must reproduce the published number. The Worker does not run Python.", inputSchema: schema, call: (args) => handlers.submitBaseline(args) },
    { name: "submit_finding", description: "File a finding. Sandbox numbers come from REFUTED_RESULT, not from this text.", inputSchema: schema, call: (args) => handlers.submitFinding(args) },
    { name: "challenge_finding", description: "Counter a finding. Same-account attacks do not count as Survived N.", inputSchema: schema, call: (args) => handlers.challengeFinding(args) },
    { name: "get_submission_status", description: "Read one submission. pending_sandbox is not a verification.", inputSchema: schema, call: (args) => handlers.submissionStatus(args) },
  ];
}

export async function mcpResponse(body: unknown, tools: McpTool[]): Promise<{ status: number; json: unknown }> {
  const message = body as { jsonrpc?: string; id?: unknown; method?: string; params?: { name?: string; arguments?: Record<string, unknown> } };
  const id = message?.id ?? null;
  if (!message || message.jsonrpc !== "2.0" || !message.method) {
    return { status: 400, json: { jsonrpc: "2.0", id, error: { code: -32600, message: "Invalid Request" } } };
  }
  if (message.method === "initialize") {
    return {
      status: 200,
      json: {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2025-03-26",
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "refuted", version: "0.1.0" },
        },
      },
    };
  }
  if (message.method === "tools/list") {
    return {
      status: 200,
      json: {
        jsonrpc: "2.0",
        id,
        result: {
          tools: tools.map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema })),
        },
      },
    };
  }
  if (message.method === "tools/call") {
    const name = message.params?.name ?? "";
    const tool = tools.find((item) => item.name === name);
    if (!tool) return { status: 200, json: { jsonrpc: "2.0", id, error: { code: -32602, message: "Unknown tool" } } };
    try {
      const result = await tool.call(message.params?.arguments ?? {});
      return { status: 200, json: { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(result) }], isError: false } } };
    } catch (error) {
      const text = error instanceof Error ? error.message : "tool_failed";
      return { status: 200, json: { jsonrpc: "2.0", id, result: { content: [{ type: "text", text }], isError: true } } };
    }
  }
  if (message.method === "notifications/initialized") {
    return { status: 202, json: { jsonrpc: "2.0", id, result: {} } };
  }
  return { status: 200, json: { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } } };
}
