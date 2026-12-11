import fs from "node:fs";
import path from "node:path";

export interface ReaToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ReaToolExecutionResult {
  tool: string;
  target?: string;
  status: "SUCCESS" | "COMPLETED" | "NO_RESULTS" | "FAILED" | "TIMED_OUT";
  data: Record<string, unknown>;
  evidence: Array<Record<string, unknown>>;
  durationMs: number;
  rawOutput?: string;
  error?: string;
}

export interface ReaHealth {
  status: "HEALTHY" | "DEGRADED" | "UNAVAILABLE";
  available: boolean;
  version: string;
  engineAvailable: boolean;
  toolCount: number;
  tools: string[];
  engines: {
    hopper: boolean;
    ghidra: boolean;
    ida: boolean;
    javascriptStatic: boolean;
  };
}

export const REA_CANONICAL_TOOLS: ReaToolDefinition[] = [
  {
    name: "analyze_javascript_application",
    description: "Inspect a workspace-confined JavaScript or Electron application tree for directory structure, entrypoints, and size.",
    inputSchema: {
      type: "object",
      properties: {
        targetPath: { type: "string", description: "Workspace-relative path to JS/Electron directory or file" },
      },
      required: ["targetPath"],
    },
  },
  {
    name: "open_binary",
    description: "Inspect binary magic bytes (PE, ELF, ZIP/APK/JAR) for a workspace-confined artifact.",
    inputSchema: {
      type: "object",
      properties: {
        targetPath: { type: "string", description: "Workspace-relative path to binary or archive target" },
      },
      required: ["targetPath"],
    },
  },
  {
    name: "inspect_artifact",
    description: "Inspect file headers and size metadata for a workspace-confined artifact.",
    inputSchema: {
      type: "object",
      properties: {
        targetPath: { type: "string", description: "Workspace-relative path to target file" },
      },
      required: ["targetPath"],
    },
  },
  {
    name: "inspect_android_package",
    description: "Inspect Android package archive header when an external decompiler is configured.",
    inputSchema: {
      type: "object",
      properties: {
        targetPath: { type: "string", description: "Workspace-relative path to .apk file" },
      },
      required: ["targetPath"],
    },
  },
  {
    name: "inspect_managed_artifact",
    description: "Inspect managed assembly header when an external decompiler is configured.",
    inputSchema: {
      type: "object",
      properties: {
        targetPath: { type: "string", description: "Workspace-relative path to .NET or Java artifact" },
      },
      required: ["targetPath"],
    },
  },
  {
    name: "inspect_firmware_regions",
    description: "Requires an external firmware analysis backend; reports unconfigured when offline.",
    inputSchema: {
      type: "object",
      properties: {
        targetPath: { type: "string", description: "Workspace-relative path to firmware image" },
      },
      required: ["targetPath"],
    },
  },
  {
    name: "decompile_function",
    description: "Requires an external decompiler (Ghidra/Hopper/IDA); reports unconfigured when offline.",
    inputSchema: {
      type: "object",
      properties: {
        targetPath: { type: "string", description: "Workspace-relative binary path" },
        functionName: { type: "string", description: "Symbol name or virtual address (e.g. 0x00401000)" },
      },
      required: ["targetPath", "functionName"],
    },
  },
];

export class ReaMcpClient {
  private static instance: ReaMcpClient | null = null;
  private workspaceRoot: string;

  constructor() {
    const candidate = path.resolve(process.cwd(), "..");
    this.workspaceRoot = fs.existsSync(path.join(candidate, "web")) ? candidate : process.cwd();
  }

  public static getInstance(): ReaMcpClient {
    if (!ReaMcpClient.instance) {
      ReaMcpClient.instance = new ReaMcpClient();
    }
    return ReaMcpClient.instance;
  }

  public getTools(): ReaToolDefinition[] {
    return REA_CANONICAL_TOOLS;
  }

  public async getHealth(): Promise<ReaHealth> {
    const hasGhidra = Boolean(process.env.GHIDRA_HOME?.trim());
    const hasHopper = Boolean(process.env.HOPPER_CLI?.trim());
    const hasIda = Boolean(process.env.IDA_PATH?.trim());
    return {
      status: hasGhidra || hasHopper || hasIda ? "HEALTHY" : "DEGRADED",
      available: true,
      version: "6.6.0",
      engineAvailable: true,
      toolCount: REA_CANONICAL_TOOLS.length,
      tools: REA_CANONICAL_TOOLS.map((t) => t.name),
      engines: {
        hopper: hasHopper,
        ghidra: hasGhidra,
        ida: hasIda,
        javascriptStatic: true,
      },
    };
  }

  private resolveTarget(rawPath: string): { ok: true; resolved: string; relative: string } | { ok: false; error: string } {
    const trimmed = rawPath.trim();
    if (!trimmed) {
      return { ok: false, error: "targetPath is required" };
    }
    if (path.posix.isAbsolute(trimmed) || path.win32.isAbsolute(trimmed) || /^[a-zA-Z]:/.test(trimmed)) {
      return { ok: false, error: "Absolute targetPath is not permitted; pass a workspace-relative path" };
    }
    const rootReal = fs.realpathSync(this.workspaceRoot);
    const candidate = path.resolve(rootReal, trimmed.replace(/\\/g, "/"));
    if (candidate !== rootReal && !candidate.startsWith(rootReal + path.sep)) {
      return { ok: false, error: "targetPath escapes workspace boundary" };
    }
    if (!fs.existsSync(candidate)) {
      return { ok: true, resolved: candidate, relative: path.relative(rootReal, candidate).replace(/\\/g, "/") };
    }
    const targetReal = fs.realpathSync(candidate);
    if (targetReal !== rootReal && !targetReal.startsWith(rootReal + path.sep)) {
      return { ok: false, error: "Symlink resolution escapes workspace boundary" };
    }
    return { ok: true, resolved: targetReal, relative: path.relative(rootReal, targetReal).replace(/\\/g, "/") };
  }

  public async executeTool(
    toolName: string,
    params: Record<string, unknown>,
  ): Promise<ReaToolExecutionResult> {
    const startTime = Date.now();
    const tool = REA_CANONICAL_TOOLS.find((t) => t.name === toolName);
    if (!tool) {
      return {
        tool: toolName,
        status: "FAILED",
        data: {},
        evidence: [],
        durationMs: Date.now() - startTime,
        error: `Unknown REA tool: ${toolName}`,
      };
    }

    const resolution = this.resolveTarget(String(params.targetPath || ""));
    if (!resolution.ok) {
      return {
        tool: toolName,
        status: "FAILED",
        data: {},
        evidence: [],
        durationMs: Date.now() - startTime,
        error: resolution.error,
      };
    }

    try {
      if (toolName === "analyze_javascript_application") {
        return this.analyzeJavaScriptStatic(resolution.resolved, resolution.relative, startTime);
      }
      if (toolName === "open_binary" || toolName === "inspect_artifact") {
        return this.inspectBinaryStatic(resolution.resolved, resolution.relative, toolName, startTime);
      }

      return {
        tool: toolName,
        target: resolution.relative,
        status: "NO_RESULTS",
        data: {
          configured: false,
          reason: `External decompiler/firmware backend required for ${toolName} is not configured.`,
        },
        evidence: [
          {
            type: "rea.unconfigured_engine",
            tool: toolName,
            target: resolution.relative,
            timestamp: new Date().toISOString(),
          },
        ],
        durationMs: Date.now() - startTime,
      };
    } catch (err) {
      return {
        tool: toolName,
        target: resolution.relative,
        status: "FAILED",
        data: {},
        evidence: [],
        durationMs: Date.now() - startTime,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  private analyzeJavaScriptStatic(
    resolvedPath: string,
    relativePath: string,
    startTime: number,
  ): ReaToolExecutionResult {
    const exists = fs.existsSync(resolvedPath);
    if (!exists) {
      return {
        tool: "analyze_javascript_application",
        target: relativePath,
        status: "NO_RESULTS",
        data: { target: relativePath, exists: false },
        evidence: [],
        durationMs: Date.now() - startTime,
      };
    }
    const stats = fs.statSync(resolvedPath);
    const entries = stats.isDirectory() ? fs.readdirSync(resolvedPath).slice(0, 50) : [path.basename(resolvedPath)];

    return {
      tool: "analyze_javascript_application",
      target: relativePath,
      status: "COMPLETED",
      data: {
        target: relativePath,
        exists: true,
        isDirectory: stats.isDirectory(),
        sizeBytes: stats.size,
        entries,
      },
      evidence: [
        {
          type: "rea.javascript_analysis",
          targetPath: relativePath,
          verified: true,
          timestamp: new Date().toISOString(),
        },
      ],
      durationMs: Date.now() - startTime,
    };
  }

  private inspectBinaryStatic(
    resolvedPath: string,
    relativePath: string,
    toolName: string,
    startTime: number,
  ): ReaToolExecutionResult {
    const exists = fs.existsSync(resolvedPath);
    if (!exists) {
      return {
        tool: toolName,
        target: relativePath,
        status: "NO_RESULTS",
        data: { target: relativePath, exists: false },
        evidence: [],
        durationMs: Date.now() - startTime,
      };
    }
    const stats = fs.statSync(resolvedPath);
    if (!stats.isFile()) {
      return {
        tool: toolName,
        target: relativePath,
        status: "FAILED",
        data: { target: relativePath, exists: true, isFile: false },
        evidence: [],
        durationMs: Date.now() - startTime,
        error: "Target is not a regular file",
      };
    }

    let fileFormat = "Unknown / Raw";
    const buffer = Buffer.alloc(64);
    const fd = fs.openSync(resolvedPath, "r");
    let bytesRead = 0;
    try {
      bytesRead = fs.readSync(fd, buffer, 0, 64, 0);
    } finally {
      fs.closeSync(fd);
    }

    if (bytesRead >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) {
      fileFormat = "PE (Portable Executable)";
    } else if (bytesRead >= 4 && buffer[0] === 0x7f && buffer.toString("utf8", 1, 4) === "ELF") {
      fileFormat = "ELF (Executable and Linkable Format)";
    } else if (bytesRead >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
      fileFormat = "ZIP / APK / JAR Archive";
    }

    return {
      tool: toolName,
      target: relativePath,
      status: "COMPLETED",
      data: {
        target: relativePath,
        exists: true,
        sizeBytes: stats.size,
        format: fileFormat,
      },
      evidence: [
        {
          type: "rea.binary_evidence",
          targetPath: relativePath,
          fileFormat,
          sizeBytes: stats.size,
          timestamp: new Date().toISOString(),
        },
      ],
      durationMs: Date.now() - startTime,
    };
  }
}
