import type { MaskedOwnerInfo, VehicleVerificationResult } from "./types";

/**
 * API/persistence-safe owner projection. Raw personal identifiers from a
 * provider are not copied into another user's response or cache entry.
 */
export function publicOwnerInfo(owner: MaskedOwnerInfo, privileged = false): MaskedOwnerInfo {
  if (privileged) return { ...owner, isMasked: false };
  const mask = (value: string | null, label = "PROTECTED") => value ? `[${label}]` : null;
  return {
    ownerName: mask(owner.ownerName, "PROTECTED - owner redacted"),
    fatherName: mask(owner.fatherName, "PROTECTED - father redacted"),
    mobileNumber: mask(owner.mobileNumber, "PROTECTED - contact redacted"),
    permanentAddress: mask(owner.permanentAddress, "PROTECTED - address redacted"),
    presentAddress: mask(owner.presentAddress, "PROTECTED - address redacted"),
    chassisNumber: mask(owner.chassisNumber, "MASKED"),
    engineNumber: mask(owner.engineNumber, "MASKED"),
    isMasked: true,
  };
}

export function publicVehicleResult(result: VehicleVerificationResult, actorRole?: string): VehicleVerificationResult {
  // raw_payload can contain the upstream response, including unmasked owner
  // fields and untrusted markup. It is retained only by a separately authorized
  // evidence store, never by the normal lookup/report/cache response.
  const { raw_payload: _rawPayload, ...safeResult } = result;
  const privileged = actorRole === "law_enforcement" || actorRole === "judicial_authority";
  return { ...safeResult, owner_info: publicOwnerInfo(result.owner_info, privileged) };
}

export function escapeReportHtml(value: unknown): string {
  return String(value ?? "N/A").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}
