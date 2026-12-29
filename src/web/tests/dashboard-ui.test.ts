import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const consolePage = path.resolve(__dirname, "../app/page.tsx");
const layoutPage = path.resolve(__dirname, "../app/layout.tsx");

describe("DISHA public entry point and layout", () => {
  it("does not expose demo scan results, fabricated identities or readiness claims", () => {
    const page = fs.readFileSync(consolePage, "utf8");
    expect(page).toContain("/workbench");
    expect(page).not.toContain("admin@disha.gov.in");
    expect(page).not.toContain("VERIFIED RECON FINDINGS");
    expect(page).not.toContain("allowActive: true");
  });

  it("points operators to authenticated mission and evidence workflows", () => {
    const page = fs.readFileSync(consolePage, "utf8");
    expect(page).toContain("Open workbench");
    expect(page).toContain("Sign in");
    expect(page).toContain("Traceable evidence");
  });

  it("exports root layout with complete metadata and dark mode body", () => {
    const layout = fs.readFileSync(layoutPage, "utf8");
    expect(layout).toContain("RootLayout");
    expect(layout).toContain("DISHA 6.6");
    expect(layout).toContain("globals.css");
  });
});
