import crypto from "node:crypto";
import type { NormalizedPlate, VehicleProviderHealth, VehicleQueryContext, VehicleVerificationResult } from "../types";
import type { ProviderLookupResult, VehicleProvider } from "./provider-interface";

/**
 * Offline, jurisdiction-only public reference.
 *
 * This provider does not query VAHAN and does not know a vehicle's owner,
 * specifications, insurance or compliance status. Never synthesize those facts
 * from a registration number. Only the public administrative RTO mapping and
 * format classification are returned.
 */
export class PublicRTOReferenceProvider implements VehicleProvider {
  readonly id = "public_rto_reference";
  readonly name = "Public RTO Jurisdiction Directory";
  readonly priority = 100;
  readonly isLiveProvider = false;

  async health(): Promise<VehicleProviderHealth> {
    return {
      id: this.id,
      name: this.name,
      status: "healthy",
      configured: true,
      latencyMs: 1,
      detail: "Offline Indian state/UT and RTO jurisdiction directory; no owner or vehicle-compliance records.",
    };
  }

  async verifyRegistration(plate: NormalizedPlate, context: VehicleQueryContext): Promise<ProviderLookupResult> {
    const now = new Date();
    const utcTime = now.toISOString();
    const istTime = now.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour12: false });
    const rawPayload: Record<string, unknown> = {
      source: "public_rto_jurisdiction_directory",
      registration_number: plate.normalized,
      plate_format: plate.format,
      state_code: plate.stateCode ?? null,
      state_name: plate.stateName ?? null,
      rto_code: plate.rtoCode ?? null,
      rto_name: plate.rtoName ?? null,
      is_valid_format: plate.isValid,
      resolution_scope: "public_geographical_administrative_reference",
      registry_system: "MoRTH National Numbering Plan",
      portal_url: "https://parivahan.gov.in/",
      owner_or_compliance_lookup_performed: false,
    };
    const rawHash = crypto.createHash("sha256").update(JSON.stringify(rawPayload)).digest("hex");
    const normHash = crypto.createHash("sha256").update(JSON.stringify({
      registration: plate.normalized, state: plate.stateName, rto: plate.rtoName, type: "public_reference", timestamp: utcTime,
    })).digest("hex");

    const result: VehicleVerificationResult = {
      registration_number: plate.normalized,
      status: "PUBLIC_REFERENCE",
      data_type: "public_reference",
      source: "Public RTO Jurisdiction Directory",
      provider_id: this.id,
      retrieved_at: utcTime,
      retrieved_at_ist: istTime,
      plate,
      vehicle: {
        registrationNumber: plate.normalized,
        registrationDate: null,
        state: plate.stateName ?? null,
        stateCode: plate.stateCode ?? null,
        rto: plate.rtoName ?? null,
        rtoCode: plate.rtoCode ?? null,
        vehicleCategory: "unknown",
        vehicleClass: null,
        manufacturer: null,
        model: null,
        modelVariant: null,
        fuelType: null,
        color: null,
        manufacturingMonthYear: null,
        emissionNorms: null,
        engineCapacityCc: null,
        seatingCapacity: null,
        bodyType: null,
        unladenWeightKg: null,
        grossVehicleWeightKg: null,
        wheelbaseMm: null,
        statusAsOn: null,
        rcStatus: null,
        rcFinancer: null,
        isFinanced: false,
      },
      compliance: {
        insuranceStatus: "UNAVAILABLE",
        insuranceCompany: null,
        insurancePolicyNumber: null,
        insuranceValidUntil: null,
        daysUntilInsuranceExpiry: null,
        pucStatus: "UNAVAILABLE",
        pucNumber: null,
        pucValidUntil: null,
        daysUntilPucExpiry: null,
        fitnessStatus: "UNAVAILABLE",
        fitnessValidUntil: null,
        daysUntilFitnessExpiry: null,
        taxStatus: "UNAVAILABLE",
        taxValidUntil: null,
        isLifetimeTax: false,
      },
      owner_info: {
        ownerName: null,
        fatherName: null,
        mobileNumber: null,
        permanentAddress: null,
        presentAddress: null,
        chassisNumber: null,
        engineNumber: null,
        isMasked: true,
      },
      evidence: {
        sourceId: this.id,
        sourceName: this.name,
        sourceReference: `REF-RTO-${plate.normalized}`,
        retrievedAtUtc: utcTime,
        retrievedAtIst: istTime,
        rawResponseHashSha256: rawHash,
        normalizedHashSha256: normHash,
        caseId: context.caseId ?? null,
        investigatorId: context.investigatorId ?? null,
        purpose: context.purpose,
        dataFreshness: "reference_archive",
        integrityStatus: "tamper_evident_anchored",
      },
      warnings: [
        "Only registration-format and public RTO jurisdiction were resolved. No owner, vehicle specification, insurance or compliance lookup was performed.",
        "No owner, address, phone, chassis, engine, manufacturer or statutory-compliance fact is available from this offline directory.",
      ],
      raw_payload: rawPayload,
    };

    return { success: true, result, rawPayload };
  }
}
