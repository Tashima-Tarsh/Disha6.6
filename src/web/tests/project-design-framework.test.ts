import { describe, expect, it } from "vitest";
import { generateProjectDesignBrief } from "../services/project-design/generator";
import { projectDesignBriefSchema, projectDesignInputSchema } from "../lib/project-design/types";

const input = projectDesignInputSchema.parse({
  entry: "idea",
  title: "Evidence-aware breach research",
  summary: "Assess whether bounded public breach records can produce a useful reviewed research brief.",
  goal: "Reduce manual review time while preserving source provenance.",
  approach: "Compare two approved public sources against the existing manual workflow.",
  significance: "Reviewers spend more time evaluating claims and less time assembling records.",
  knownRisks: ["Coverage may be incomplete"],
  fixedConstraint: "Passive public sources only.",
  timeframe: "4 weeks",
  successMeasure: "Twenty historical claims with source pointers retained for at least 90% of records.",
});

describe("Project Design deterministic framework", () => {
  it("produces a valid structured brief with explicit uncertainty and decision gates", () => {
    const generated = generateProjectDesignBrief(input);
    expect(() => projectDesignBriefSchema.parse(generated.brief)).not.toThrow();
    expect(generated.generator).toBe("deterministic-framework-v1");
    expect(generated.usedFallback).toBe(true);
    expect(generated.fallbackReason).toContain("no AI provider");
    expect(generated.brief.assumptions.every(item => item.status === "unverified")).toBe(true);
    expect(generated.brief.decisions.length).toBeGreaterThanOrEqual(3);
    expect(generated.brief.decisions.every(item => item.gate === "revise")).toBe(true);
    expect(generated.brief.risks[0].risk).toBe("Coverage may be incomplete");
    expect(generated.brief.risks.every(item => item.mitigation && item.trigger)).toBe(true);
    expect(generated.brief.framing.fixedConstraint).toBe(input.fixedConstraint);
    expect(generated.brief.framing.researchQuestion).not.toContain("..?");
  });

  it("changes the research question for troubleshooting and strategic decisions", () => {
    const problem = generateProjectDesignBrief({ ...input, entry: "problem" });
    const strategy = generateProjectDesignBrief({ ...input, entry: "strategy" });
    expect(problem.brief.framing.researchQuestion).toContain("What is preventing");
    expect(strategy.brief.framing.researchQuestion).toContain("Which option");
  });

  it("rejects incomplete or over-bounded planning input", () => {
    expect(() => projectDesignInputSchema.parse({ ...input, summary: "short" })).toThrow();
    expect(() => projectDesignInputSchema.parse({ ...input, knownRisks: Array(13).fill("risk") })).toThrow();
    expect(() => projectDesignInputSchema.parse({ ...input, unexpected: true })).toThrow();
  });
});
