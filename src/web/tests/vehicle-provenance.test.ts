import { describe, expect, it } from "vitest";
import { PublicRTOReferenceProvider } from "../lib/vehicle/providers/public-rto-provider";
import { parseIndianRegistration } from "../lib/vehicle/validator";

describe("public vehicle reference provenance", () => {
  it("returns jurisdiction evidence without inventing owner, vehicle or compliance facts", async () => {
    const provider = new PublicRTOReferenceProvider();
    const response = await provider.verifyRegistration(parseIndianRegistration("DL01AB1234"), { purpose: "provenance_test" });
    expect(response.success).toBe(true);
    const result = response.result!;
    expect(result.status).toBe("PUBLIC_REFERENCE");
    expect(result.data_type).toBe("public_reference");
    expect(result.plate.stateName).toBe("Delhi");
    expect(result.plate.rtoName).toContain("Mall Road");
    expect(result.owner_info.ownerName).toBeNull();
    expect(result.owner_info.mobileNumber).toBeNull();
    expect(result.owner_info.chassisNumber).toBeNull();
    expect(result.owner_info.isMasked).toBe(true);
    expect(result.vehicle.manufacturer).toBeNull();
    expect(result.vehicle.rcStatus).toBeNull();
    expect(result.compliance.insuranceStatus).toBe("UNAVAILABLE");
    expect(result.compliance.insuranceCompany).toBeNull();
    expect(result.compliance.insurancePolicyNumber).toBeNull();
    expect(result.compliance.pucStatus).toBe("UNAVAILABLE");
    expect(result.compliance.taxStatus).toBe("UNAVAILABLE");
    expect(result.warnings.join(" ")).toContain("No owner");
    expect(JSON.stringify(result)).not.toContain("Nitish Kumar");
    expect(JSON.stringify(result)).not.toContain("Vikram Singh");
  });

  it("does not generate deterministic personal identities for arbitrary plates", async () => {
    const provider = new PublicRTOReferenceProvider();
    const response = await provider.verifyRegistration(parseIndianRegistration("KA01AB1234"), { purpose: "no_synthesis_test" });
    expect(response.result!.vehicle.manufacturer).toBeNull();
    expect(response.result!.owner_info.ownerName).toBeNull();
    expect(response.result!.raw_payload).not.toHaveProperty("reference_tier", "sovereign_reference_synthesis");
  });
});
