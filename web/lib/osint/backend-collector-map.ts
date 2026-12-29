import { isIP } from "node:net";
import { z } from "zod";

export type BackendCollectorBinding = {
  collector: string;
  targetType: "email" | "username" | "phone" | "ip" | "query" | "technique_id" | "path" | "coordinates" | "status" | "none";
  identityConfirmation?: boolean;
};

// Only bind an upstream when the backend actually implements that project/API.
export const BACKEND_COLLECTOR_BINDINGS: Record<string, BackendCollectorBinding> = {
  holehe: { collector: "Holehe", targetType: "email", identityConfirmation: true },
  maigret: { collector: "Maigret", targetType: "username", identityConfirmation: true },
  phoneinfoga: { collector: "PhoneInfoga", targetType: "phone", identityConfirmation: true },
  sherlock: { collector: "Sherlock", targetType: "username", identityConfirmation: true },
  shadowfinder: { collector: "Bellingcat ShadowFinder (Solar Chrono)", targetType: "coordinates" },
  "bellingcat-shadowfinder": { collector: "Bellingcat ShadowFinder (Solar Chrono)", targetType: "coordinates" },
  "security-detections-mcp": { collector: "security-detections-search", targetType: "query" },
  "suricata-mcp": { collector: "suricata-alert-query", targetType: "ip" },
  "mitre-mcp": { collector: "mitre-technique-lookup", targetType: "technique_id" },
  "semgrep-mcp": { collector: "semgrep-scan", targetType: "path" },
  "iris-mcp-server": { collector: "iris-list-cases", targetType: "status" },
};

const targetSchemas = {
  email: z.string().trim().email().max(320),
  username: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9_.-]+$/),
  phone: z.string().trim().regex(/^\+?[0-9][0-9 ()-]{5,24}$/),
  ip: z.string().trim().refine((value) => isIP(value) !== 0, "invalid_ip"),
  query: z.string().trim().min(1).max(200),
  technique_id: z.string().trim().toUpperCase().regex(/^T\d{4}(?:\.\d{3})?$/),
  path: z.string().trim().min(1).max(512),
  coordinates: z.string().trim().regex(/^-?(?:\d{1,2}|1[0-7]\d|180)(?:\.\d+)?\s*,\s*-?(?:\d{1,2}|1[0-7]\d|180)(?:\.\d+)?$/),
  status: z.string().trim().max(100).regex(/^[A-Za-z0-9_-]+$/),
  none: z.string().trim().max(200),
} as const;

export function buildBackendCollectorRequest(toolId: string, target: string): Record<string, unknown> | null {
  const binding = BACKEND_COLLECTOR_BINDINGS[toolId.toLowerCase()];
  if (!binding) return null;
  const value = targetSchemas[binding.targetType].parse(target);
  const inputs: Record<string, unknown> = {};
  if (binding.targetType === "coordinates") {
    const [lat, lon] = value.split(",").map(Number);
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error("invalid_coordinates");
    Object.assign(inputs, { lat, lon });
  } else if (binding.targetType === "none") {
    inputs.status = value || "all";
  } else {
    inputs[binding.targetType] = value;
  }
  return { collector: binding.collector, ...inputs, identityConfirmed: binding.identityConfirmation === true };
}
