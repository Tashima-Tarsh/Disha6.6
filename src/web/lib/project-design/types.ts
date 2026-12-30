import { z } from "zod";

export const projectDesignEntrySchema = z.enum(["idea", "problem", "strategy"]);
export const projectDesignStatusSchema = z.enum(["draft", "approved"]);
export const projectDesignImpactSchema = z.enum(["incremental", "significant", "transformative"]);
export const projectDesignFeasibilitySchema = z.enum(["uncertain", "plausible", "supported"]);
export const projectRiskSeveritySchema = z.enum(["low", "medium", "high"]);
export const projectDecisionGateSchema = z.enum(["proceed", "revise", "stop"]);

const shortText = z.string().trim().min(1).max(500);
const longText = z.string().trim().min(1).max(4_000);
const boundedList = <T extends z.ZodType>(schema: T, maximum = 12) => z.array(schema).max(maximum);

export const projectDesignInputSchema = z.object({
  entry: projectDesignEntrySchema,
  title: z.string().trim().min(3).max(160),
  summary: z.string().trim().min(12).max(2_000),
  goal: longText,
  approach: longText,
  significance: longText,
  knownRisks: boundedList(shortText),
  fixedConstraint: z.string().trim().min(3).max(500),
  timeframe: z.string().trim().min(1).max(80),
  successMeasure: longText,
}).strict();

export const projectAssumptionSchema = z.object({
  id: z.string(),
  statement: shortText,
  evidenceRequired: shortText,
  status: z.literal("unverified"),
});

export const projectRiskSchema = z.object({
  id: z.string(),
  risk: shortText,
  severity: projectRiskSeveritySchema,
  mitigation: shortText,
  trigger: shortText,
});

export const projectMetricSchema = z.object({
  id: z.string(),
  outcome: shortText,
  measure: shortText,
  acceptanceGate: shortText,
});

export const projectDecisionSchema = z.object({
  id: z.string(),
  question: shortText,
  gate: projectDecisionGateSchema,
  rationale: shortText,
  nextStep: shortText,
});

export const projectDesignBriefSchema = z.object({
  framing: z.object({
    entry: projectDesignEntrySchema,
    researchQuestion: shortText,
    executiveSummary: z.string().min(1).max(2_000),
    impact: projectDesignImpactSchema,
    feasibility: projectDesignFeasibilitySchema,
    fixedConstraint: shortText,
    flexibleParameters: boundedList(shortText, 6),
  }),
  assumptions: boundedList(projectAssumptionSchema),
  risks: boundedList(projectRiskSchema),
  metrics: boundedList(projectMetricSchema, 8),
  decisions: boundedList(projectDecisionSchema, 8),
  contingencies: boundedList(shortText, 8),
}).strict();

export const projectDesignRevisionSchema = z.object({
  revision: z.number().int().positive(),
  input: projectDesignInputSchema,
  brief: projectDesignBriefSchema,
  briefHash: z.string().regex(/^[a-f0-9]{64}$/),
  generator: z.literal("deterministic-framework-v1"),
  createdBy: z.string().min(1).max(320),
  createdAt: z.string().datetime(),
  approvedBy: z.string().min(1).max(320).nullable().default(null),
  approvedAt: z.string().datetime().nullable().default(null),
});

export const projectDesignProjectSchema = z.object({
  id: z.string().uuid(),
  ownerUserId: z.string().min(1).max(320),
  title: z.string().min(3).max(160),
  status: projectDesignStatusSchema,
  currentRevision: z.number().int().positive(),
  approvedRevision: z.number().int().positive().nullable(),
  approvedBy: z.string().max(320).nullable(),
  approvedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  persistence: z.enum(["postgresql", "memory-development"]),
  revisions: boundedList(projectDesignRevisionSchema, 100),
});

export const projectDesignCreateSchema = z.object({ input: projectDesignInputSchema }).strict();
export const projectDesignUpdateSchema = z.object({
  expectedRevision: z.number().int().positive(),
  input: projectDesignInputSchema,
}).strict();
export const projectDesignApprovalSchema = z.object({
  expectedRevision: z.number().int().positive(),
  confirmation: z.literal("I reviewed the assumptions and evidence gaps"),
}).strict();

export type ProjectDesignEntry = z.infer<typeof projectDesignEntrySchema>;
export type ProjectDesignInput = z.infer<typeof projectDesignInputSchema>;
export type ProjectDesignBrief = z.infer<typeof projectDesignBriefSchema>;
export type ProjectDesignRevision = z.infer<typeof projectDesignRevisionSchema>;
export type ProjectDesignProject = z.infer<typeof projectDesignProjectSchema>;
export type ProjectDesignProjectSummary = Omit<ProjectDesignProject, "revisions">;
