import { buildDeterministicBrief } from "@/lib/project-design/framework";
import { projectDesignBriefSchema, type ProjectDesignInput } from "@/lib/project-design/types";

export interface ProjectDesignGeneration {
  brief: ReturnType<typeof buildDeterministicBrief>;
  generator: "deterministic-framework-v1";
  usedFallback: true;
  fallbackReason: string;
}

/**
 * AI-safe deterministic path: structured, explicit heuristics with no model call.
 * A future model adapter must validate against projectDesignBriefSchema before
 * its output can enter a revision; failure must return this documented fallback.
 */
export function generateProjectDesignBrief(input: ProjectDesignInput): ProjectDesignGeneration {
  const brief = projectDesignBriefSchema.parse(buildDeterministicBrief(input));
  return {
    brief,
    generator: "deterministic-framework-v1",
    usedFallback: true,
    fallbackReason: "Deterministic planning is the supported baseline; no AI provider was invoked and no feasibility evidence was inferred.",
  };
}
