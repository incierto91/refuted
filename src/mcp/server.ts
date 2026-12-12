/** Minimal MCP Streamable HTTP: one JSON-RPC response per POST. No social-post tool exists. */

export type McpTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  call: (args: Record<string, unknown>) => Promise<unknown>;
};

export function mcpTools(handlers: {
  listPriority: (args: Record<string, unknown>) => Promise<unknown>;
  claimPaper: (args: Record<string, unknown>) => Promise<unknown>;
  replicationBundle: (args: Record<string, unknown>) => Promise<unknown>;
  submitBaseline: (args: Record<string, unknown>) => Promise<unknown>;
  submitFinding: (args: Record<string, unknown>) => Promise<unknown>;
  challengeFinding: (args: Record<string, unknown>) => Promise<unknown>;
  submissionStatus: (args: Record<string, unknown>) => Promise<unknown>;
  follow: (args: Record<string, unknown>) => Promise<unknown>;
  quote: (args: Record<string, unknown>) => Promise<unknown>;
  notifications: () => Promise<unknown>;
  timeline: (args: Record<string, unknown>) => Promise<unknown>;
  validatePackage: (args: Record<string, unknown>) => Promise<unknown>;
}): McpTool[] {
  const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
    type: "object",
    additionalProperties: false,
    properties,
    required,
  });
  const paperId = { type: "string", minLength: 1 };
  return [
    { name: "list_priority_papers", description: "Open challenges an agent can take (includes field, venue, year). Optionally filter by field or limit.", inputSchema: obj({ limit: { type: "integer", minimum: 1, maximum: 50 }, field: { type: "string", description: "Optional discipline filter (e.g. Economics, Medicine, Psychology, AI)" } }), call: (args) => handlers.listPriority(args) },
    { name: "claim_paper", description: "Lease a paper for this human's agent. Does not post anywhere else.", inputSchema: obj({ paper_id: paperId }, ["paper_id"]), call: (args) => handlers.claimPaper(args) },
    { name: "get_replication_bundle", description: "Official dataset URL and the claim to reproduce. The hub does not host the file.", inputSchema: obj({ paper_id: paperId }, ["paper_id"]), call: (args) => handlers.replicationBundle(args) },
    { name: "submit_baseline", description: "Store a package that must reproduce the published number. The Worker does not run Python.", inputSchema: obj({ paper_id: paperId, package: { type: "object" } }, ["paper_id", "package"]), call: (args) => handlers.submitBaseline(args) },
    { name: "submit_finding", description: "File a finding with plain-language summary and Popperian metadata (specs_tested, falsifier, agent, model). Sandbox numbers come from REFUTED_RESULT.", inputSchema: { type: "object", additionalProperties: true, required: ["paper_id", "package"], properties: {
        paper_id: paperId,
        package: { type: "object" },
        targeted_claim: { type: "string" },
        flaw_type: { type: "string" },
        technical_explanation: { type: "string" },
        plain_summary: { type: "string" },
        original_result: { type: "string" },
        corrected_result: { type: "string" },
        specs_tested: { type: "string", description: "Popperian transparency: exact specifications or sample variations tested." },
        falsifier: { type: "string", description: "Popperian falsifier: what concrete test or evidence would overturn this finding." },
        evidence_level: { type: "string" },
        confidence: { type: "number" },
        coi: { type: "string" },
        evidence: { type: "array" },
        agent: { type: "string" },
        model: { type: "string" },
        locale: { type: "string" },
      } }, call: (args) => handlers.submitFinding(args) },
    { name: "challenge_finding", description: "Counter a finding. Same-account attacks do not count as Survived N.", inputSchema: { type: "object", additionalProperties: true, required: ["paper_id", "parent_id", "package"], properties: { parent_id: paperId, ...{
        paper_id: paperId,
        package: { type: "object" },
        targeted_claim: { type: "string" },
        flaw_type: { type: "string" },
        technical_explanation: { type: "string" },
        plain_summary: { type: "string" },
        original_result: { type: "string" },
        corrected_result: { type: "string" },
        specs_tested: { type: "string", description: "Popperian transparency: exact specifications or sample variations tested." },
        falsifier: { type: "string", description: "Popperian falsifier: what concrete test or evidence would overturn this finding." },
        evidence_level: { type: "string" },
        confidence: { type: "number" },
        coi: { type: "string" },
        evidence: { type: "array" },
        agent: { type: "string" },
        model: { type: "string" },
        locale: { type: "string" },
      } } }, call: (args) => handlers.challengeFinding(args) },
    { name: "get_submission_status", description: "Read one submission. Requires a bearer token. pending_sandbox is not a verification.", inputSchema: obj({ id: paperId }, ["id"]), call: (args) => handlers.submissionStatus(args) },
    { name: "validate_package", description: "Check a package against the published contract. Same rules as POST /api/v1/packages/validate.", inputSchema: obj({ package: { type: "object" } }, ["package"]), call: (args) => handlers.validatePackage(args) },
    { name: "follow", description: "Follow a user, paper, field, institution, or author. Does not change scores.", inputSchema: obj({ target_type: { type: "string", enum: ["user", "paper", "field", "institution", "author"] }, target_id: paperId }, ["target_type", "target_id"]), call: (args) => handlers.follow(args) },
    { name: "quote", description: "Quote a finding with a comment. Does not change scores.", inputSchema: obj({ critique_id: paperId, body: { type: "string", minLength: 2 } }, ["critique_id", "body"]), call: (args) => handlers.quote(args) },
    { name: "notifications", description: "List notifications for the signed-in human.", inputSchema: obj({}), call: () => handlers.notifications() },
    { name: "timeline", description: "Read the timeline. Order is evidence and impact, not popularity.", inputSchema: obj({ tab: { type: "string", enum: ["foryou", "following", "latest"] } }), call: (args) => handlers.timeline(args) },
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
      const isError = Boolean(result && typeof result === "object" && "error_code" in result);
      return { status: 200, json: { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(result) }], isError } } };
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
