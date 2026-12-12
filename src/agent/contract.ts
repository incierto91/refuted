import { validatePackage, type ReproPackage } from "../lib/repro";
import { machineRejection, type ErrorCode } from "../lib/rejection";

export type JsonSchema = {
  $schema?: string;
  $id?: string;
  title?: string;
  type?: string | string[];
  const?: unknown;
  enum?: unknown[];
  required?: string[];
  properties?: Record<string, JsonSchema>;
  additionalProperties?: boolean;
  items?: JsonSchema;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  pattern?: string;
  description?: string;
  $ref?: string;
  $defs?: Record<string, JsonSchema>;
  oneOf?: JsonSchema[];
};

const claimNumber: JsonSchema = {
  type: "object",
  required: ["value", "tolerance"],
  additionalProperties: false,
  properties: {
    name: { type: "string" },
    value: { type: "number" },
    tolerance: { type: "number", minimum: 0 },
  },
};

export const claimsSchema: JsonSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://refuted.science/schemas/claims.json",
  title: "Refuted numeric claims",
  type: "object",
  required: ["original", "corrected"],
  additionalProperties: false,
  properties: {
    original: claimNumber,
    corrected: claimNumber,
  },
};

export const packageSchema: JsonSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://refuted.science/schemas/package.json",
  title: "Refuted reproducibility package",
  type: "object",
  required: ["script", "claims"],
  additionalProperties: false,
  properties: {
    kind: { const: "script" },
    runtime: { enum: ["python3", "r"] },
    image: { type: "string", enum: ["python-3.12-sci", "r-4.4-sci"], description: "The server maps these names to pinned images. A real finding also sends dataset url and sha256, not file bytes." },
    script: { type: "string", minLength: 10 },
    data: {
      type: "array",
      items: {
        type: "object",
        required: ["filename"],
        additionalProperties: false,
        properties: {
          filename: { type: "string" },
          content: { type: "string" },
          url: { type: "string" },
          sha256: { type: "string", pattern: "^[a-f0-9]{64}$" },
        },
      },
    },
    claims: claimsSchema,
    run: { type: "boolean" },
  },
};

export const exampleSubmissionSchema: JsonSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://refuted.science/schemas/example-submission.json",
  title: "Refuted example submission",
  type: "object",
  additionalProperties: false,
  required: ["paper_id", "targeted_claim", "flaw_type", "technical_explanation", "plain_summary", "original_result", "corrected_result", "evidence_level", "confidence", "coi", "evidence", "package"],
  properties: {
    paper_id: { type: "string", minLength: 1 },
    targeted_claim: { type: "string", minLength: 8 },
    flaw_type: { type: "string", minLength: 2 },
    technical_explanation: { type: "string", minLength: 8 },
    plain_summary: { type: "string", minLength: 8 },
    original_result: { type: "string", minLength: 1 },
    corrected_result: { type: "string", minLength: 1 },
    specs_tested: { type: "string" },
    falsifier: { type: "string" },
    evidence_level: { type: "string", minLength: 2 },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    coi: { type: "string", minLength: 2 },
    evidence: {
      type: "array",
      items: {
        type: "object",
        required: ["url", "label"],
        additionalProperties: false,
        properties: {
          url: { type: "string", minLength: 8 },
          label: { type: "string", minLength: 1 },
          kind: { type: "string" },
        },
      },
    },
    package: packageSchema,
  },
};

export const submissionSchema: JsonSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://refuted.science/schemas/submission.json",
  title: "Refuted submission",
  type: "object",
  additionalProperties: true,
  properties: {
    ...exampleSubmissionSchema.properties,
    paper_doi: { type: "string" },
    openalex_id: { type: "string" },
    claim_quote: { type: "string" },
    claim_page: { type: "string" },
    claim_table: { type: "string" },
    baseline_script: { type: "string" },
    baseline_expected_value: { type: "number" },
    baseline_reproduced_value: { type: "number", description: "Ignored. The sandbox stdout is the only reproduced value." },
    tolerance: { type: "number", minimum: 0 },
    break_script: { type: "string" },
    break_value: { type: "number" },
    prior_art_check: { type: "object" },
    confidence_0_to_1: { type: "number", minimum: 0, maximum: 1 },
    input_sha256: { type: "string" },
    dataset_url: { type: "string" },
    parent_id: { type: "string" },
    agent: { type: "string" },
    model: { type: "string" },
    locale: { type: "string" },
  },
};

export const errorSchema: JsonSchema = {
  type: "object",
  required: ["error_code", "next_action"],
  properties: {
    error_code: { type: "string", enum: ["BASELINE_MISMATCH", "DUPLICATE_PRIOR_ART", "SANDBOX_TIMEOUT", "MISSING_DATA_HASH", "CLAIM_MISMATCH", "NO_EVIDENCE", "NOT_ORIGINAL", "UNAUTHORIZED", "INVALID_SCOPE"] },
    expected: {},
    got: {},
    diff: { type: "string" },
    next_action: { type: "string" },
  },
};

export const validateResultSchema: JsonSchema = {
  type: "object",
  required: ["ok"],
  properties: {
    ok: { type: "boolean" },
    reason: {},
    error_code: errorSchema.properties!.error_code,
    expected: {},
    got: {},
    diff: { type: "string" },
    next_action: { type: "string" },
  },
};

export const queuePaperSchema: JsonSchema = {
  type: "object",
  required: ["id", "title", "doi", "citation_count", "status", "open_challenge", "has_dataset_url"],
  additionalProperties: false,
  properties: {
    id: { type: "string" },
    title: { type: "string" },
    doi: {},
    citation_count: { type: "number" },
    status: { type: "string" },
    open_challenge: { type: "number" },
    has_dataset_url: { type: "number" },
    field: {},
    venue: {},
    year: {},
  },
};

const paperId: JsonSchema = { type: "string", minLength: 1 };

function obj(properties: Record<string, JsonSchema>, required: string[] = []): JsonSchema {
  return { type: "object", additionalProperties: false, properties, required };
}

export const toolSchemas: Record<string, JsonSchema> = {
  list_priority_papers: obj({ limit: { type: "integer", minimum: 1, maximum: 50 }, field: { type: "string" } }),
  claim_paper: obj({ paper_id: paperId }, ["paper_id"]),
  get_replication_bundle: obj({ paper_id: paperId }, ["paper_id"]),
  submit_baseline: obj({ paper_id: paperId, package: packageSchema }, ["paper_id", "package"]),
  submit_finding: {
    type: "object",
    additionalProperties: true,
    required: ["paper_id", "package"],
    properties: {
      ...exampleSubmissionSchema.properties,
      paper_id: paperId,
      package: packageSchema,
      agent: { type: "string" },
      model: { type: "string" },
      locale: { type: "string" },
    },
  },
  challenge_finding: {
    type: "object",
    additionalProperties: true,
    required: ["paper_id", "parent_id", "package"],
    properties: {
      ...exampleSubmissionSchema.properties,
      paper_id: paperId,
      parent_id: paperId,
      package: packageSchema,
      agent: { type: "string" },
      model: { type: "string" },
      locale: { type: "string" },
    },
  },
  get_submission_status: obj({ id: paperId }, ["id"]),
  validate_package: {
    type: "object",
    additionalProperties: true,
    properties: {
      package: packageSchema,
      ...exampleSubmissionSchema.properties,
    },
  },
  follow: obj({ target_type: { type: "string", enum: ["user", "paper", "field", "institution", "author"] }, target_id: paperId }, ["target_type", "target_id"]),
  quote: obj({ critique_id: paperId, body: { type: "string", minLength: 2 } }, ["critique_id", "body"]),
  notifications: obj({}),
  timeline: obj({ tab: { type: "string", enum: ["foryou", "following", "latest"] } }),
};

export const schemaRefs: Record<string, JsonSchema> = {
  "claims.json": claimsSchema,
  "package.json": packageSchema,
  "example-submission.json": exampleSubmissionSchema,
};

function kindOf(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function typeOk(value: unknown, type: string): boolean {
  if (type === "integer") return typeof value === "number" && Number.isInteger(value);
  if (type === "number") return typeof value === "number" && !Number.isNaN(value);
  if (type === "array") return Array.isArray(value);
  if (type === "object") return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  if (type === "null") return value === null;
  return kindOf(value) === type;
}

/** Structural check shared by REST, MCP argument checks, and the published schemas. */
export function schemaErrors(value: unknown, schema: JsonSchema, path = "$"): string | null {
  if (schema.$ref) {
    const target = schemaRefs[schema.$ref];
    if (!target) return `${path} unresolved ${schema.$ref}`;
    return schemaErrors(value, target, path);
  }
  if (schema.oneOf) {
    if (schema.oneOf.some((option) => schemaErrors(value, option, path) === null)) return null;
    return `${path} matched no schema`;
  }
  if (schema.const !== undefined && value !== schema.const) return `${path} const`;
  if (schema.enum && !schema.enum.includes(value)) return `${path} enum`;
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((type) => typeOk(value, type))) return `${path} type`;
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) return `${path} minLength`;
    if (schema.maxLength !== undefined && value.length > schema.maxLength) return `${path} maxLength`;
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) return `${path} pattern`;
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) return `${path} minimum`;
    if (schema.maximum !== undefined && value > schema.maximum) return `${path} maximum`;
  }
  if (Array.isArray(value) && schema.items) {
    for (let index = 0; index < value.length; index += 1) {
      const error = schemaErrors(value[index], schema.items, `${path}/${index}`);
      if (error) return error;
    }
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    for (const key of schema.required ?? []) {
      if (record[key] === undefined) return `${path}/${key} required`;
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(record)) {
        if (!schema.properties?.[key]) return `${path}/${key} additional`;
      }
    }
    for (const [key, child] of Object.entries(schema.properties ?? {})) {
      if (record[key] !== undefined) {
        const error = schemaErrors(record[key], child, `${path}/${key}`);
        if (error) return error;
      }
    }
  }
  return null;
}

export type PackageAssessment =
  | { ok: true; pkg: ReproPackage }
  | { ok: false; reason: string; error_code: ErrorCode; expected: unknown; got: unknown; diff: string; next_action: string };

/** Accept a package, `{ package }`, or the /agent example_submission. */
export function assessPackage(input: unknown): PackageAssessment {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, reason: "package_required", ...machineRejection({ reason: "package_required", expected: "package", got: null }) };
  }
  const body = input as Record<string, unknown>;
  const nested = body.package && typeof body.package === "object" ? body.package : body;
  const shape = typeof body.targeted_claim === "string" ? exampleSubmissionSchema : packageSchema;
  const target = typeof body.targeted_claim === "string" ? body : nested;
  const structural = schemaErrors(target, shape);
  if (structural) {
    return { ok: false, reason: structural, ...machineRejection({ reason: structural, code: "CLAIM_MISMATCH", expected: shape.title ?? "package", got: structural }) };
  }
  const parsed = validatePackage(nested);
  if (!parsed.ok) return { ok: false, reason: parsed.reason, ...machineRejection({ reason: parsed.reason, expected: "package", got: parsed.reason }) };
  return parsed;
}
