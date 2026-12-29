import type {
  AdapterPlan,
  InvestigationMode,
  Jurisdiction,
  SearchUniverse,
  SourcePolicy,
  TargetType,
  TimeRange,
} from "../investigation/types";
import { buildUniversalOsintPlan } from "./universal-osint-search";

export interface TargetRouteOptions {
  identityAuthorized?: boolean;
  activeAuthorized?: boolean;
  searchUniverse?: SearchUniverse;
  investigationMode?: InvestigationMode;
  sourcePolicy?: SourcePolicy;
  jurisdiction?: Jurisdiction;
  timeRange?: TimeRange;
  selectedToolIds?: string[];
}

export type AdapterSourceClass =
  | "government"
  | "authoritative_registry"
  | "curated_cti"
  | "worker_scanner"
  | "public_archive"
  | "public_discovery";

export interface AdapterSourceMeta {
  sourceClass: AdapterSourceClass;
  authorityLevel: "official" | "primary" | "secondary" | "aggregator";
  jurisdiction: "india" | "global";
  compatibleUniverses: SearchUniverse[];
  compatibleTypes: TargetType[];
}

const ADAPTER_METADATA: Record<string, AdapterSourceMeta> = {
  "public-cisa-kev": { sourceClass: "government", authorityLevel: "official", jurisdiction: "global", compatibleUniverses: ["cyber", "government", "universal", "osint"], compatibleTypes: ["cve", "ioc"] },
  "public-nvd-cve": { sourceClass: "government", authorityLevel: "official", jurisdiction: "global", compatibleUniverses: ["cyber", "government", "universal", "osint"], compatibleTypes: ["cve", "ioc"] },
  "public-sec-edgar": { sourceClass: "government", authorityLevel: "official", jurisdiction: "global", compatibleUniverses: ["company", "government", "universal", "osint"], compatibleTypes: ["company", "topic"] },
  "public-noaa-space-weather": { sourceClass: "government", authorityLevel: "official", jurisdiction: "global", compatibleUniverses: ["government", "universal", "osint"], compatibleTypes: ["topic"] },
  "public-india-vehicle-format": { sourceClass: "government", authorityLevel: "official", jurisdiction: "india", compatibleUniverses: ["vehicle", "government", "universal", "osint"], compatibleTypes: ["vehicle_identifier"] },
  "authorized-vahan-registry": { sourceClass: "government", authorityLevel: "official", jurisdiction: "india", compatibleUniverses: ["vehicle", "government", "universal", "osint"], compatibleTypes: ["vehicle_identifier"] },
  "authorized-echallan": { sourceClass: "government", authorityLevel: "official", jurisdiction: "india", compatibleUniverses: ["vehicle", "government", "universal", "osint"], compatibleTypes: ["vehicle_identifier"] },

  "public-dns-google": { sourceClass: "authoritative_registry", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["domain", "cyber", "osint", "universal"], compatibleTypes: ["domain", "url"] },
  "public-rdap": { sourceClass: "authoritative_registry", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["domain", "cyber", "osint", "universal"], compatibleTypes: ["domain", "ip", "url", "asn"] },
  "public-certificate-transparency": { sourceClass: "authoritative_registry", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["domain", "cyber", "osint", "universal"], compatibleTypes: ["domain", "url", "certificate"] },
  "public-ripestat-whois": { sourceClass: "authoritative_registry", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["cyber", "osint", "universal"], compatibleTypes: ["ip", "asn"] },
  "public-celestrak-gp": { sourceClass: "authoritative_registry", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["universal", "osint"], compatibleTypes: ["norad_id", "topic"] },
  "public-epss": { sourceClass: "authoritative_registry", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["cyber", "osint", "universal"], compatibleTypes: ["cve", "ioc"] },
  "public-opensanctions": { sourceClass: "authoritative_registry", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["person", "company", "government", "universal", "osint"], compatibleTypes: ["person_name", "company", "topic"] },
  "public-opencorporates": { sourceClass: "authoritative_registry", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["company", "person", "universal", "osint"], compatibleTypes: ["company", "person_name", "topic"] },
  "public-wikidata-search": { sourceClass: "authoritative_registry", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["universal", "person", "company", "location", "document", "government", "osint"], compatibleTypes: ["person_name", "company", "location", "topic", "document"] },
  "public-openalex": { sourceClass: "authoritative_registry", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["document", "universal", "osint"], compatibleTypes: ["topic", "document"] },
  "public-reliefweb": { sourceClass: "authoritative_registry", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["location", "universal", "osint"], compatibleTypes: ["location", "topic"] },

  "public-threatfox": { sourceClass: "curated_cti", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["cyber", "osint", "universal"], compatibleTypes: ["ioc", "file_hash", "domain", "ip", "url"] },
  "public-malwarebazaar": { sourceClass: "curated_cti", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["cyber", "osint", "universal"], compatibleTypes: ["file_hash", "ioc"] },
  "service-opencti": { sourceClass: "curated_cti", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["cyber", "osint", "universal"], compatibleTypes: ["domain", "url", "ip", "asn", "file_hash", "ioc", "cve", "certificate"] },
  "service-intelowl": { sourceClass: "curated_cti", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["cyber", "osint", "universal"], compatibleTypes: ["domain", "url", "ip", "file_hash", "ioc"] },
  "service-dfir-iris": { sourceClass: "curated_cti", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["cyber", "osint", "universal"], compatibleTypes: ["domain", "url", "ip", "file_hash", "ioc", "cve", "topic"] },
  "service-velociraptor": { sourceClass: "curated_cti", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["cyber", "osint"], compatibleTypes: ["ip", "file_hash", "ioc", "topic"] },
  "service-flowsint": { sourceClass: "public_discovery", authorityLevel: "aggregator", jurisdiction: "global", compatibleUniverses: ["osint", "universal", "cyber"], compatibleTypes: ["domain", "url", "ip", "asn", "person_name", "company", "topic", "email", "username", "ioc", "repository"] },
  "passive-shodan": { sourceClass: "curated_cti", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["domain", "cyber", "osint", "universal"], compatibleTypes: ["domain", "url", "ip", "asn"] },

  "public-wayback-cdx": { sourceClass: "public_archive", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["domain", "osint", "universal"], compatibleTypes: ["domain", "url"] },
  "public-common-crawl": { sourceClass: "public_archive", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["domain", "osint", "universal"], compatibleTypes: ["domain", "url"] },

  "public-gdelt-news": { sourceClass: "public_discovery", authorityLevel: "aggregator", jurisdiction: "global", compatibleUniverses: ["universal", "person", "domain", "company", "location", "document", "osint"], compatibleTypes: ["domain", "url", "ip", "asn", "cve", "person_name", "company", "location", "topic", "email", "phone", "username", "vehicle_identifier", "file_hash", "certificate", "ioc", "norad_id", "repository"] },
  "public-brave-search": { sourceClass: "public_discovery", authorityLevel: "aggregator", jurisdiction: "global", compatibleUniverses: ["universal", "person", "domain", "company", "location", "document", "osint"], compatibleTypes: ["domain", "url", "ip", "asn", "person_name", "company", "location", "topic", "email", "phone", "username", "vehicle_identifier", "cve", "file_hash", "ioc", "certificate", "norad_id", "repository"] },
  "public-github-repository": { sourceClass: "public_discovery", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["cyber", "universal", "osint"], compatibleTypes: ["repository", "url"] },
  "astra6-theharvester": { sourceClass: "worker_scanner", authorityLevel: "aggregator", jurisdiction: "global", compatibleUniverses: ["domain", "osint", "universal"], compatibleTypes: ["domain", "url"] },
  "astra6-owasp-amass": { sourceClass: "worker_scanner", authorityLevel: "aggregator", jurisdiction: "global", compatibleUniverses: ["domain", "cyber", "osint", "universal"], compatibleTypes: ["domain", "url"] },
  "astra6-subfinder": { sourceClass: "worker_scanner", authorityLevel: "aggregator", jurisdiction: "global", compatibleUniverses: ["domain", "cyber", "osint", "universal"], compatibleTypes: ["domain", "url"] },
  "astra6-spiderfoot": { sourceClass: "worker_scanner", authorityLevel: "aggregator", jurisdiction: "global", compatibleUniverses: ["domain", "cyber", "osint", "universal"], compatibleTypes: ["domain", "url", "ip"] },
  "astra6-recon-ng": { sourceClass: "worker_scanner", authorityLevel: "aggregator", jurisdiction: "global", compatibleUniverses: ["domain", "osint", "universal"], compatibleTypes: ["domain", "url"] },
  "astra6-photon": { sourceClass: "worker_scanner", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["domain", "osint", "universal"], compatibleTypes: ["domain", "url"] },
  "astra6-phoneinfoga": { sourceClass: "worker_scanner", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["phone", "osint", "universal"], compatibleTypes: ["phone", "phone_number"] as unknown as TargetType[] },
  "astra6-sherlock": { sourceClass: "worker_scanner", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["person", "osint", "universal"], compatibleTypes: ["username"] },
  "astra6-maigret": { sourceClass: "worker_scanner", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["person", "osint", "universal"], compatibleTypes: ["username"] },
  "astra6-holehe": { sourceClass: "worker_scanner", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["email", "osint", "universal"], compatibleTypes: ["email"] },
  "astra6-instaloader": { sourceClass: "worker_scanner", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["person", "osint", "universal"], compatibleTypes: ["username"] },
  "astra6-telegram-public": { sourceClass: "worker_scanner", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["person", "osint", "universal"], compatibleTypes: ["username", "topic"] },
  "astra6-user-scanner": { sourceClass: "worker_scanner", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["person", "email", "osint", "universal"], compatibleTypes: ["email", "username"] },
  "astra6-toutatis": { sourceClass: "worker_scanner", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["person", "osint", "universal"], compatibleTypes: ["username"] },
  "astra6-mrholmes": { sourceClass: "worker_scanner", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["person", "domain", "phone", "osint", "universal"], compatibleTypes: ["username", "domain", "phone", "phone_number"] as unknown as TargetType[] },
  "astra6-onionsearch": { sourceClass: "worker_scanner", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["cyber", "osint", "universal"], compatibleTypes: ["topic", "domain"] },
  "astra6-xurlfind3r": { sourceClass: "worker_scanner", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["domain", "cyber", "osint", "universal"], compatibleTypes: ["domain", "url"] },

  "openosint-dns": { sourceClass: "public_discovery", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["domain", "cyber", "osint", "universal"], compatibleTypes: ["domain", "url"] },
  "openosint-rdap": { sourceClass: "authoritative_registry", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["domain", "cyber", "osint", "universal"], compatibleTypes: ["domain", "ip", "url", "asn"] },
  "openosint-whois": { sourceClass: "authoritative_registry", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["domain", "cyber", "osint", "universal"], compatibleTypes: ["domain", "url"] },
  "openosint-dorks": { sourceClass: "public_discovery", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["domain", "cyber", "osint", "universal", "person", "company"], compatibleTypes: ["domain", "person_name", "company", "topic", "url"] },
  "openosint-ip": { sourceClass: "curated_cti", authorityLevel: "secondary", jurisdiction: "global", compatibleUniverses: ["cyber", "osint", "universal", "domain"], compatibleTypes: ["ip", "domain"] },
  "openosint-github": { sourceClass: "public_discovery", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["cyber", "universal", "osint"], compatibleTypes: ["repository", "url", "topic", "person_name"] },
  "openosint-github-forensics": { sourceClass: "public_discovery", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["cyber", "universal", "osint", "person"], compatibleTypes: ["repository", "url", "topic", "person_name"] },
  "openosint-mcp": { sourceClass: "public_discovery", authorityLevel: "aggregator", jurisdiction: "global", compatibleUniverses: ["domain", "cyber", "osint", "universal", "person", "email"], compatibleTypes: ["domain", "ip", "url", "email", "repository", "person_name", "topic"] },
  "sovereign-breach-datasets": { sourceClass: "curated_cti", authorityLevel: "primary", jurisdiction: "global", compatibleUniverses: ["universal", "company", "cyber", "osint", "domain", "person", "email"], compatibleTypes: ["company", "topic", "domain", "email", "username", "person_name", "url", "ip", "ioc"] },
};

const displayName = (adapterId: string) =>
  adapterId
    .replace(/^public-/, "")
    .replace(/^astra6-/, "")
    .replace(/^service-/, "")
    .replace(/^authorized-/, "")
    .replace(/^openosint-/, "OpenOSINT ")
    .replace(/-/g, " ");

function add(
  plan: AdapterPlan[],
  adapterId: string,
  sourceName: string,
  input: Record<string, unknown>,
  reason: string,
  initialStatus?: AdapterPlan["initialStatus"],
) {
  if (plan.some((p) => p.adapterId === adapterId)) return;
  plan.push({ adapterId, sourceName, input, reason, initialStatus });
}

function addPublicDiscovery(plan: AdapterPlan[], target: string) {
  const query = `"${target.replace(/["\\]/g, " ")}"`;
  add(plan, "public-gdelt-news", "GDELT", { query, maxRecords: 15 }, "Public reporting mentioning the target.");
  add(
    plan,
    "public-brave-search",
    "Brave Search",
    { query },
    "Indexed public web references.",
    process.env.BRAVE_SEARCH_API_KEY ? undefined : "NOT_CONFIGURED",
  );
}

function astraApproval(toolId: string, targetType: string, identityAuthorized: boolean, activeAuthorized: boolean) {
  const identitySensitive = ["email", "phone", "phone_number", "username"].includes(targetType);
  const activeSensitive = toolId === "photon";
  const identityApproved = !identitySensitive
    || (process.env.DISHA_IDENTITY_ENUMERATION_APPROVED === "true" && identityAuthorized);
  const activeApproved = !activeSensitive
    || (process.env.DISHA_ACTIVE_RECON_APPROVED === "true" && activeAuthorized);
  return { identitySensitive, activeSensitive, identityApproved, activeApproved, approved: identityApproved && activeApproved };
}

function addAstraRoute(
  plan: AdapterPlan[],
  adapterId: string,
  sourceName: string,
  target: string,
  targetType: string,
  identityAuthorized = false,
  activeAuthorized = false,
) {
  const toolId = adapterId.replace(/^astra6-/, "");
  const envKey = `DISHA_ASTRA6_${toolId.toUpperCase().replace(/-/g, "_")}_ENABLED`;
  const enabled = Boolean(process.env.DATABASE_URL)
    && (process.env[envKey] === "true" || process.env.DISHA_ASTRA6_ALL_TOOLS_ENABLED === "true");
  const approval = astraApproval(toolId, targetType, identityAuthorized, activeAuthorized);
  const initialStatus: AdapterPlan["initialStatus"] | undefined = !enabled
    ? "NOT_CONFIGURED"
    : !approval.approved
      ? "RESTRICTED"
      : undefined;
  const reason = !enabled
    ? "ASTRA 6 worker bridge requires DATABASE_URL and the tool enable flag."
    : !approval.identityApproved
      ? "Identity-oriented ASTRA execution requires deployment approval plus operator/admin authorization for this investigation."
      : !approval.activeApproved
        ? "Photon crawling requires deployment approval plus operator/admin authorization for this investigation."
        : "Execute through the isolated ASTRA 6 worker queue and return normalized evidence.";

  add(
    plan,
    adapterId,
    sourceName,
    {
      target,
      targetType,
      ...(approval.identitySensitive ? { identityAuthorization: approval.identityApproved } : {}),
      ...(approval.activeSensitive ? { activeAuthorization: approval.activeApproved } : {}),
    },
    reason,
    initialStatus,
  );
}

function addIdentityBoundaries(plan: AdapterPlan[]) {
  const approved = process.env.DISHA_IDENTITY_ENUMERATION_APPROVED === "true";
  if (!approved) {
    add(plan, "restricted-private-data", "Private / stolen credential datasets", {}, "Private and stolen datasets require deployment authorization.", "BLOCKED");
    add(plan, "authorized-exposure", "Authorized exposure checks", {}, "Requires explicit authorization workflow.", "RESTRICTED");
  } else {
    add(
      plan,
      "sovereign-breach-directory",
      "Sovereign & Global Breach Correlation",
      {},
      "Active correlation across 12+ sovereign Indian and international breach repositories (Dominos, ICMR, ECI, MobiKwik, VCDB, etc.).",
    );
  }
}


function addThreatFox(plan: AdapterPlan[], target: string, kind: "ioc" | "file_hash") {
  add(
    plan,
    "public-threatfox",
    "ThreatFox",
    { value: target, kind },
    "Defensive public threat-intelligence lookup. Requires an abuse.ch Auth-Key.",
    process.env.THREATFOX_AUTH_KEY ? undefined : "NOT_CONFIGURED",
  );
}

function addMalwareBazaar(plan: AdapterPlan[], hash: string) {
  add(
    plan,
    "public-malwarebazaar",
    "MalwareBazaar",
    { hash },
    "Defensive malware metadata lookup only; DISHA never downloads the sample.",
    process.env.MALWAREBAZAAR_AUTH_KEY ? undefined : "NOT_CONFIGURED",
  );
}

function serviceConfigured(...names: string[]): boolean {
  return names.every((name) => Boolean(process.env[name]?.trim()));
}

function addOpenCti(plan: AdapterPlan[], target: string) {
  add(
    plan,
    "service-opencti",
    "OpenCTI",
    { query: target },
    "Bounded read-only search of the configured OpenCTI STIX graph.",
    serviceConfigured("OPENCTI_BASE_URL", "OPENCTI_TOKEN") ? undefined : "NOT_CONFIGURED",
  );
}

function addIntelOwl(plan: AdapterPlan[], target: string) {
  const configured = Boolean(
    process.env.INTELOWL_BASE_URL?.trim() &&
    process.env.INTELOWL_API_KEY?.trim() &&
    (process.env.INTELOWL_ANALYZERS_ALLOWLIST?.trim() || process.env.INTELOWL_ANALYZERS?.trim())
  );
  add(
    plan,
    "service-intelowl",
    "IntelOwl",
    { observable: target },
    "Observable enrichment through the configured IntelOwl service using only the server-side analyzer allowlist.",
    configured ? undefined : "NOT_CONFIGURED",
  );
}

function addOpenSanctions(plan: AdapterPlan[], target: string, schema: "Person" | "Company") {
  add(
    plan,
    "public-opensanctions",
    "OpenSanctions",
    { query: target, schema },
    "Public sanctions/PEP/entity discovery; returned search results remain unverified identity candidates.",
    process.env.OPENSANCTIONS_API_KEY ? undefined : "NOT_CONFIGURED",
  );
}

function addOpenCorporates(plan: AdapterPlan[], target: string, kind: "company" | "officer") {
  add(
    plan,
    "public-opencorporates",
    "OpenCorporates",
    { query: target, kind },
    "Public corporate/officer record discovery. Name matches require corroboration.",
    process.env.OPENCORPORATES_API_TOKEN ? undefined : "NOT_CONFIGURED",
  );
}

type RouteContext = {
  plan: AdapterPlan[];
  target: string;
  type: TargetType;
  options: TargetRouteOptions;
  identityAuthorized: boolean;
  activeAuthorized: boolean;
  universe: SearchUniverse;
};

function routeContext(target: string, type: TargetType, options: TargetRouteOptions): RouteContext {
  return {
    plan: [],
    target,
    type,
    options,
    identityAuthorized: options.identityAuthorized === true,
    activeAuthorized: options.activeAuthorized === true,
    universe: options.searchUniverse ?? "universal",
  };
}

function addUniversalRoutes(ctx: RouteContext) {
  const { plan, target, type, universe } = ctx;
  if (["domain", "url", "ip", "asn", "cve", "norad_id", "repository"].includes(type) || universe === "domain" || universe === "cyber") {
    const input =
      type === "norad_id"
        ? `NORAD ${target}`
        : type === "url"
          ? new URL(target).hostname
          : target;
    for (const run of buildUniversalOsintPlan(input).runs) {
      add(plan, run.adapterId, displayName(run.adapterId), run.input, run.reason);
    }
  }
}

function addPersonRoutes(ctx: RouteContext) {
  if (ctx.type !== "person_name") return;
  const { plan, target, identityAuthorized } = ctx;
  add(plan, "openosint-dorks", "OpenOSINT Dorks", { target }, "Search dork query generation for deep web discovery.");
  add(plan, "public-wikidata-search", "Wikidata", { query: target, limit: 12 }, "Distinct public entity records; identity remains unverified.");
  addOpenSanctions(plan, target, "Person");
  addOpenCorporates(plan, target, "officer");
  addPublicDiscovery(plan, target);
  add(plan, "public-openalex", "OpenAlex", { query: target, limit: 8 }, "Academic publication records and verified affiliations.");
  const handleCandidate = target.replace(/[^A-Za-z0-9_.-]/g, "").toLowerCase();
  if (handleCandidate.length >= 2) {
    add(plan, "openosint-github-forensics", "OpenOSINT GitHub Forensics", { handle: handleCandidate }, "Deep forensic GitHub reconnaissance: hidden/unlinked commit emails, cryptographic SSH/GPG keys, and diurnal timezone attribution.");
    if (identityAuthorized) {
      addAstraRoute(plan, "astra6-sherlock", "Sherlock", handleCandidate, "username", identityAuthorized);
      addAstraRoute(plan, "astra6-maigret", "Maigret", handleCandidate, "username", identityAuthorized);
    }
  }
}

function addCompanyTopicRoutes(ctx: RouteContext) {
  if (!(ctx.type === "company" || ctx.type === "topic" || ctx.universe === "company" || ctx.universe === "government")) return;
  const { plan, target } = ctx;
  add(plan, "openosint-dorks", "OpenOSINT Dorks", { target }, "Search dork query generation for deep corporate/topic discovery.");
  add(plan, "public-wikidata-search", "Wikidata", { query: target, limit: 12 }, "Distinct public entity records; identity remains unverified.");
  addPublicDiscovery(plan, target);
  add(plan, "public-openalex", "OpenAlex", { query: target, limit: 8 }, "Scholarly publications and organizational research output.");
  add(plan, "sovereign-breach-datasets", "Sovereign Breach Registry", { target }, "Historical data breach and leak repositories (175+ major corporate & government leaks, Sony Hack, WikiLeaks SpyFiles).");
}

function addCompanyRegistryRoutes(ctx: RouteContext) {
  if (!(ctx.type === "company" || ctx.universe === "company")) return;
  const { plan, target } = ctx;
  addOpenSanctions(plan, target, "Company");
  addOpenCorporates(plan, target, "company");
  add(
    plan,
    "public-sec-edgar",
    "SEC EDGAR",
    { cik: target, query: target },
    "Official SEC public corporate filings registry.",
  );
}

function addLocationRoutes(ctx: RouteContext) {
  if (!(ctx.type === "location" || ctx.universe === "location")) return;
  add(
    ctx.plan,
    "public-reliefweb",
    "ReliefWeb",
    { query: ctx.target, limit: 12 },
    "Humanitarian and regional crisis intelligence from ReliefWeb.",
  );
}

function addDocumentRoutes(ctx: RouteContext) {
  if (!(ctx.type === "document" || ctx.universe === "document")) return;
  add(
    ctx.plan,
    "public-openalex",
    "OpenAlex",
    { query: ctx.target, limit: 12 },
    "Global academic and scholarly research publications graph.",
  );
}

function addIdentifierRoutes(ctx: RouteContext) {
  if (["email", "phone", "username", "vehicle_identifier", "file_hash", "certificate", "ioc"].includes(ctx.type)) {
    addPublicDiscovery(ctx.plan, ctx.target);
  }
}

function addFileHashRoutes(ctx: RouteContext) {
  if (!(ctx.type === "file_hash" || ctx.universe === "cyber")) return;
  if (ctx.type === "file_hash") {
    addThreatFox(ctx.plan, ctx.target, "file_hash");
    addMalwareBazaar(ctx.plan, ctx.target);
  }
}

function addIocRoutes(ctx: RouteContext) {
  if (ctx.type === "ioc" || ctx.universe === "cyber") {
    addThreatFox(ctx.plan, ctx.target, "ioc");
  }
}

function addOpenCtiRoutes(ctx: RouteContext) {
  if (["domain", "url", "ip", "asn", "file_hash", "ioc", "cve", "certificate"].includes(ctx.type) || ctx.universe === "cyber") {
    addOpenCti(ctx.plan, ctx.target);
  }
}

function addIntelOwlRoutes(ctx: RouteContext) {
  if (["domain", "url", "ip", "file_hash", "ioc"].includes(ctx.type) || ctx.universe === "cyber") {
    addIntelOwl(ctx.plan, ctx.target);
  }
}

function addDomainThreatRoutes(ctx: RouteContext) {
  if (["domain", "url", "ip"].includes(ctx.type) || ctx.universe === "domain") {
    addThreatFox(ctx.plan, ctx.target, "ioc");
  }
}

function addRepositoryRoutes(ctx: RouteContext) {
  if (ctx.type !== "repository") return;
  const { plan, target } = ctx;
  add(plan, "openosint-github", "OpenOSINT GitHub", { query: target }, "Public GitHub repository and developer reconnaissance via OpenOSINT MCP.");
  const handleMatch = target.match(/(?:github\.com\/|^)([a-zA-Z0-9-]+)/);
  if (handleMatch) {
    add(plan, "openosint-github-forensics", "OpenOSINT GitHub Forensics", { handle: handleMatch[1] }, "Deep forensic GitHub reconnaissance: hidden/unlinked commit emails, cryptographic SSH/GPG keys, and diurnal timezone attribution.");
  }
}

function addEmailRoutes(ctx: RouteContext) {
  if (!(ctx.type === "email" || ctx.universe === "email")) return;
  const { plan, target, identityAuthorized } = ctx;
  add(
    plan,
    "openosint-breach",
    "OpenOSINT Breach",
    { email: target },
    "Public breach verification via HaveIBeenPwned through OpenOSINT.",
    process.env.HIBP_API_KEY ? undefined : "NOT_CONFIGURED",
  );
  addAstraRoute(plan, "astra6-holehe", "Holehe", target, "email", identityAuthorized);
  addAstraRoute(plan, "astra6-user-scanner", "User Scanner", target, "email", identityAuthorized);
  addIdentityBoundaries(plan);
}

function addPhoneRoutes(ctx: RouteContext) {
  if (!(ctx.type === "phone" || ctx.universe === "phone")) return;
  const { plan, target, identityAuthorized } = ctx;
  addAstraRoute(plan, "astra6-phoneinfoga", "PhoneInfoga", target, "phone_number", identityAuthorized);
  addAstraRoute(plan, "astra6-mrholmes", "Mr. Holmes", target, "phone_number", identityAuthorized);
  addIdentityBoundaries(plan);
}

function addUsernameRoutes(ctx: RouteContext) {
  if (!(ctx.type === "username" || (ctx.universe === "person" && ctx.target.startsWith("@")))) return;
  const { plan, target, identityAuthorized } = ctx;
  addAstraRoute(plan, "astra6-sherlock", "Sherlock", target, "username", identityAuthorized);
  addAstraRoute(plan, "astra6-maigret", "Maigret", target, "username", identityAuthorized);
  addAstraRoute(plan, "astra6-user-scanner", "User Scanner", target, "username", identityAuthorized);
  addAstraRoute(plan, "astra6-toutatis", "Toutatis", target, "username", identityAuthorized);
  addAstraRoute(plan, "astra6-mrholmes", "Mr. Holmes", target, "username", identityAuthorized);
  const cleanHandle = target.replace(/^@/, "");
  add(plan, "openosint-github-forensics", "OpenOSINT GitHub Forensics", { handle: cleanHandle }, "Deep forensic GitHub reconnaissance: hidden/unlinked commit emails, cryptographic SSH/GPG keys, and diurnal timezone attribution.");
}

function addVehicleRoutes(ctx: RouteContext) {
  if (!(ctx.type === "vehicle_identifier" || ctx.universe === "vehicle")) return;
  const { plan, target } = ctx;
  add(
    plan,
    "public-india-vehicle-format",
    "India Vehicle Registration Format",
    { registration: target },
    "Validate and normalize the public Indian registration format.",
  );
  add(
    plan,
    "authorized-vahan-registry",
    "VAHAN / National Transport Registry",
    { registrationNumber: target },
    "Live multi-provider VAHAN transport registry verification with Section 63 BSA evidence anchoring.",
    "RESTRICTED",
  );
  add(
    plan,
    "authorized-echallan",
    "eChallan & Road Compliance",
    { registrationNumber: target },
    "Statutory road compliance verification: Insurance policy, PUC, Fitness, and State Motor Vehicles Tax.",
    "RESTRICTED",
  );
}

function addShodanRoutes(ctx: RouteContext) {
  if (!(["domain", "url", "ip", "asn"].includes(ctx.type) || ctx.universe === "domain")) return;
  const { plan, target, type } = ctx;
  add(
    plan,
    "passive-shodan",
    "Shodan",
    { target: type === "url" ? new URL(target).hostname : target, type: type === "url" ? "domain" : type },
    "Passive provider records only; filtered searches may consume one query credit.",
    process.env.SHODAN_API_KEY ? undefined : "NOT_CONFIGURED",
  );
}

function addDomainRoutes(ctx: RouteContext) {
  if (!(ctx.type === "domain" || ctx.type === "url" || ctx.universe === "domain" || ctx.universe === "osint")) return;
  const { plan, target, type } = ctx;
  const domain = type === "url" ? new URL(target).hostname : target;
  add(plan, "openosint-dns", "OpenOSINT DNS", { domain }, "Passive DNS & email security inspection via OpenOSINT MCP.");
  add(plan, "openosint-rdap", "OpenOSINT RDAP", { domain }, "Structured domain RDAP registration lookup via OpenOSINT MCP.");
  add(plan, "openosint-whois", "OpenOSINT WHOIS", { domain }, "Registrar WHOIS query via OpenOSINT MCP.");
  add(plan, "openosint-dorks", "OpenOSINT Dorks", { target: domain }, "Search dork query generation via OpenOSINT MCP.");
  addAstraRoute(plan, "astra6-theharvester", "theHarvester", domain, "domain");
  addAstraRoute(plan, "astra6-owasp-amass", "OWASP Amass", domain, "domain");
  addAstraRoute(plan, "astra6-subfinder", "ProjectDiscovery Subfinder", domain, "domain");
  addAstraRoute(plan, "astra6-xurlfind3r", "xurlfind3r", domain, "domain");
  addAstraRoute(plan, "astra6-spiderfoot", "SpiderFoot", domain, "domain");
  addAstraRoute(plan, "astra6-recon-ng", "Recon-ng", domain, "domain");
  addAstraRoute(plan, "astra6-photon", "Photon", domain, "domain", false, ctx.activeAuthorized);
}

function addIpRoutes(ctx: RouteContext) {
  if (ctx.type !== "ip") return;
  add(ctx.plan, "openosint-ip", "OpenOSINT IP", { ip: ctx.target }, "Passive IP reputation and ASN lookup via OpenOSINT MCP.");
  addAstraRoute(ctx.plan, "astra6-spiderfoot", "SpiderFoot", ctx.target, "ip");
}

function normalizeSelectedToolId(raw: string): { clean: string; mappedId: string } {
  const clean = raw.trim().toLowerCase();
  const knownPrefix = ["astra6-", "public-", "service-", "authorized-", "openosint-"].some((prefix) => clean.startsWith(prefix));
  return { clean, mappedId: knownPrefix ? clean : `astra6-${clean}` };
}

function addSelectedTool(ctx: RouteContext, raw: string): void {
  const { clean, mappedId } = normalizeSelectedToolId(raw);
  if (ctx.plan.some((item) => item.adapterId === mappedId || item.adapterId === clean)) return;

  const meta = ADAPTER_METADATA[mappedId] || ADAPTER_METADATA[clean];
  const sourceName = displayName(mappedId);
  if (!meta) {
    add(ctx.plan, mappedId, sourceName, { target: ctx.target }, `${sourceName} is cataloged but does not have a live production worker or adapter mapped in this deployment.`, "NOT_CONFIGURED");
    return;
  }

  const compatible = meta.compatibleTypes.includes(ctx.type) || (ctx.type === "topic" && meta.compatibleTypes.includes("topic"));
  if (!compatible) {
    add(ctx.plan, mappedId, sourceName, { target: ctx.target }, `${sourceName} is incompatible with target type '${ctx.type}'.`, "INCOMPATIBLE");
  } else if (mappedId.startsWith("astra6-")) {
    addAstraRoute(ctx.plan, mappedId, sourceName, ctx.target, ctx.type, ctx.identityAuthorized, ctx.activeAuthorized);
  } else {
    add(ctx.plan, mappedId, sourceName, { target: ctx.target }, `User explicitly selected ${sourceName}.`);
  }
}

function addSelectedToolRoutes(ctx: RouteContext): void {
  for (const raw of ctx.options.selectedToolIds ?? []) addSelectedTool(ctx, raw);
}

function sourcePolicyAllows(item: AdapterPlan, policy: SourcePolicy): boolean {
  const meta = ADAPTER_METADATA[item.adapterId];
  if (policy === "government") {
    if (meta && meta.sourceClass !== "government") return false;
    return Boolean(meta) || ["cisa", "nvd", "sec", "vahan", "echallan"].some((part) => item.adapterId.includes(part));
  }
  if (policy === "authoritative") {
    return !meta || meta.sourceClass === "government" || meta.sourceClass === "authoritative_registry";
  }
  if (policy === "public") return item.initialStatus !== "BLOCKED" && item.initialStatus !== "RESTRICTED";
  return true;
}

function investigationModeAllows(item: AdapterPlan, mode: InvestigationMode): boolean {
  if (mode !== "standard") return true;
  return item.adapterId !== "public-common-crawl" && item.adapterId !== "public-wayback-cdx";
}

function sourceClassRank(meta?: AdapterSourceMeta): number {
  if (!meta) return 50;
  if (meta.sourceClass === "government") return 10;
  if (meta.sourceClass === "authoritative_registry") return 20;
  if (meta.sourceClass === "curated_cti") return 30;
  return 40;
}

function isIndiaSource(item: AdapterPlan): boolean {
  const meta = ADAPTER_METADATA[item.adapterId];
  return meta?.jurisdiction === "india" || item.adapterId.includes("india") || item.adapterId.includes("vahan");
}

function filterAndRankRoutes(ctx: RouteContext): AdapterPlan[] {
  const sourcePolicy = ctx.options.sourcePolicy ?? "all_approved";
  const investigationMode = ctx.options.investigationMode ?? "standard";
  const jurisdiction = ctx.options.jurisdiction ?? "global";

  const filtered = ctx.plan.filter(
    (item) => sourcePolicyAllows(item, sourcePolicy) && investigationModeAllows(item, investigationMode),
  );

  if (investigationMode === "evidence_first") {
    filtered.sort((a, b) => sourceClassRank(ADAPTER_METADATA[a.adapterId]) - sourceClassRank(ADAPTER_METADATA[b.adapterId]));
  }
  if (jurisdiction === "india") {
    filtered.sort((a, b) => Number(isIndiaSource(b)) - Number(isIndiaSource(a)));
  }
  return filtered;
}

export function buildTargetRoutePlan(
  target: string,
  type: TargetType,
  options: TargetRouteOptions = {},
): AdapterPlan[] {
  const ctx = routeContext(target, type, options);
  addUniversalRoutes(ctx);
  addPersonRoutes(ctx);
  addCompanyTopicRoutes(ctx);
  addCompanyRegistryRoutes(ctx);
  addLocationRoutes(ctx);
  addDocumentRoutes(ctx);
  addIdentifierRoutes(ctx);
  addFileHashRoutes(ctx);
  addIocRoutes(ctx);
  addOpenCtiRoutes(ctx);
  addIntelOwlRoutes(ctx);
  addDomainThreatRoutes(ctx);
  addRepositoryRoutes(ctx);
  addEmailRoutes(ctx);
  addPhoneRoutes(ctx);
  addUsernameRoutes(ctx);
  addVehicleRoutes(ctx);
  addShodanRoutes(ctx);
  addDomainRoutes(ctx);
  addIpRoutes(ctx);
  addSelectedToolRoutes(ctx);
  return filterAndRankRoutes(ctx);
}