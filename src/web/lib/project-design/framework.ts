/**
 * Controlled prompt/output vocabulary for Project Design.
 * Planning outputs are hypotheses and analyst judgements, never observed evidence.
 * The deterministic generator is the supported fallback and does not call a model.
 */

import type { ProjectDesignBrief, ProjectDesignEntry, ProjectDesignInput } from "./types";

export const PROJECT_DESIGN_FRAMEWORK = {
  id: "scientific-problem-selection",
  version: 1,
  attribution: "Adapted from Fischbach & Walsh, Problem choice and decision trees in science and engineering (Cell, 2024).",
  missingSourceMaterial: "Only the supplied SKILL.md was available; its referenced detailed reference files were not supplied.",
  principles: [
    "Problem choice has more leverage than execution quality alone.",
    "Evaluate likelihood of success separately from impact if successful.",
    "Make risk explicit and manageable rather than pretending it is absent.",
    "Fix one meaningful constraint and keep other parameters open for learning.",
    "Every decision point needs an observable acceptance gate and a reversible next step.",
  ],
} as const;

const ENTRY_LABEL: Record<ProjectDesignEntry, string> = {
  idea: "Develop a research idea",
  problem: "Troubleshoot a current project",
  strategy: "Navigate a strategic decision",
};

function firstSentence(value: string): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > 440 ? `${clean.slice(0, 437)}…` : clean;
}

function questionFor(input: ProjectDesignInput): string {
  const title = input.title.replace(/[.!?]+$/, "");
  const constraint = input.fixedConstraint.replace(/[.!?]+$/, "");
  if (input.entry === "problem") return `What is preventing “${title}” from meeting its intended outcome, and which assumption should be tested first?`;
  if (input.entry === "strategy") return `Which option for “${title}” offers the best evidence-supported balance of impact, feasibility and reversible risk?`;
  return `Can “${title}” produce the stated outcome within the fixed constraint: ${constraint}?`;
}

export function buildDeterministicBrief(input: ProjectDesignInput): ProjectDesignBrief {
  const hasEvidenceLanguage = /evidence|measure|metric|baseline|test|validate|source|acceptance/i.test(
    `${input.approach} ${input.successMeasure}`,
  );
  const knownRisks = input.knownRisks.map((risk, index) => ({
    id: `R${index + 1}`,
    risk,
    severity: "high" as const,
    mitigation: "Define the smallest safe test that can confirm or reject this risk before broader investment.",
    trigger: "The assumption fails its first planned check, or its acceptance evidence cannot be obtained.",
  }));
  const inferredRisks = [
    {
      id: `R${knownRisks.length + 1}`,
      risk: "The approach may depend on an untested feasibility or data-access assumption.",
      severity: "high" as const,
      mitigation: "Run a bounded feasibility check using the intended source, method and operating constraint before scaling.",
      trigger: "Required inputs are unavailable, inaccessible or too incomplete to support the intended outcome.",
    },
    {
      id: `R${knownRisks.length + 2}`,
      risk: "A positive early result may be mistaken for evidence of general impact.",
      severity: "medium" as const,
      mitigation: "Separate technical validation from outcome validation and pre-register what would count as a meaningful result.",
      trigger: "The acceptance metric improves without a corresponding improvement in the stated real-world outcome.",
    },
  ];

  return {
    framing: {
      entry: input.entry,
      researchQuestion: questionFor(input),
      executiveSummary: `${ENTRY_LABEL[input.entry]}: ${firstSentence(input.summary)} The immediate objective is to test the highest-risk assumption rather than expand execution prematurely. ${firstSentence(input.significance)}`,
      impact: "significant",
      feasibility: hasEvidenceLanguage ? "plausible" : "uncertain",
      fixedConstraint: input.fixedConstraint,
      flexibleParameters: [
        "Source and method selection within the fixed constraint",
        "Sequence and size of validation experiments",
        "Stopping point when an acceptance gate is not met",
      ],
    },
    assumptions: [
      {
        id: "A1",
        statement: `The proposed approach can achieve the goal: ${firstSentence(input.goal)}`,
        evidenceRequired: "A bounded test using the real method and representative inputs, with a recorded result.",
        status: "unverified",
      },
      {
        id: "A2",
        statement: `The intended outcome is measurable within ${input.timeframe}.`,
        evidenceRequired: `Baseline and follow-up measurements for: ${firstSentence(input.successMeasure)}`,
        status: "unverified",
      },
      {
        id: "A3",
        statement: "Required data, permissions, expertise and operating capacity will be available when needed.",
        evidenceRequired: "Named owner, source-access confirmation and a feasible resource/time estimate.",
        status: "unverified",
      },
    ],
    risks: [...knownRisks, ...inferredRisks].slice(0, 12),
    metrics: [
      {
        id: "M1",
        outcome: firstSentence(input.significance),
        measure: firstSentence(input.successMeasure),
        acceptanceGate: `Compare the measured result against the analyst-defined baseline before the ${input.timeframe} review.`,
      },
      {
        id: "M2",
        outcome: "The central feasibility assumption is resolved with direct evidence.",
        measure: "Document the test input, procedure, observed result and limitations for A1.",
        acceptanceGate: "Proceed only if the observed result supports A1; otherwise revise the approach or stop.",
      },
      {
        id: "M3",
        outcome: "Research remains bounded and reviewable.",
        measure: `Every material action remains consistent with: ${input.fixedConstraint}`,
        acceptanceGate: "Any proposed exception requires a new revision and human review before execution.",
      },
    ],
    decisions: [
      {
        id: "D1",
        question: "Is the highest-risk assumption testable with available evidence and authority?",
        gate: "revise",
        rationale: "No project-specific execution evidence has been attached to this planning brief.",
        nextStep: "Assign A1 an owner and run the smallest bounded feasibility check; attach its actual result before approval.",
      },
      {
        id: "D2",
        question: "Does the observed result justify broader execution?",
        gate: "revise",
        rationale: "The success criterion is declared, but no baseline or observed outcome is recorded yet.",
        nextStep: "Compare M1 with its baseline, record uncertainty, and choose proceed, revise or stop with an analyst rationale.",
      },
      {
        id: "D3",
        question: "Should the project continue when the fixed constraint blocks the preferred approach?",
        gate: "revise",
        rationale: "The constraint is intentional and must not be relaxed silently to rescue the plan.",
        nextStep: "Try a smaller or alternative method inside the constraint; stop if no acceptable method remains.",
      },
    ],
    contingencies: [
      "If data access fails, narrow the research question to sources already lawfully available and record the reduced scope.",
      "If the approach underperforms, change one parameter at a time and preserve each result as a separate observation.",
      "If the fixed constraint prevents a valid test, pause execution and request a reviewed scope revision instead of bypassing it.",
      "If results are mixed, publish the uncertainty and decision rationale rather than presenting the favourable subset as conclusive.",
    ],
  };
}
