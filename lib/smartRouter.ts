export type TaskProfile =
  | "auto"
  | "general"
  | "reasoning"
  | "coding"
  | "lightweight"
  | "multimodal";

export type ResolvedTaskProfile = Exclude<TaskProfile, "auto">;

export type SmartTier =
  | "custom_gateway"
  | "gemini_cloud"
  | "google_metal"
  | "local_mlx"
  | "local_ollama";

export interface SmartChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface SmartRouterUsage {
  promptTokens: number;
  completionTokens: number;
  thoughtsTokens: number;
  totalTokens: number;
}

export interface SmartRouterResult {
  content: string;
  tier: SmartTier;
  model: string;
  latencyMs: number;
  probeMs: number;
  fallbackCount: number;
  cacheHit: boolean;
  usage: SmartRouterUsage;
}

export interface EndpointProbeResult {
  tier: Exclude<SmartTier, "gemini_cloud">;
  baseUrl: string;
  available: boolean;
  models: string[];
  selectedModel: string;
  probeMs: number;
  cacheHit: boolean;
}

export interface SmartTelemetryEvent {
  taskProfile: ResolvedTaskProfile;
  tier: SmartTier;
  model: string;
  status: "ok" | "fallback" | "error";
  latencyMs: number;
  probeMs: number;
  fallbackCount: number;
  cacheHit: boolean;
  usage: SmartRouterUsage;
  errorSummary?: string;
}

export type SmartTelemetryCallback = (
  event: SmartTelemetryEvent,
) => void | Promise<void>;

interface GeminiPart {
  text?: string;
  thought?: boolean;
}

interface GeminiCandidate {
  content?: {
    parts?: GeminiPart[];
  };
}

interface GeminiUsageMetadata {
  promptTokenCount?: number;
  completionTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
}

interface GeminiGenerateResponse {
  candidates?: GeminiCandidate[];
  usageMetadata?: GeminiUsageMetadata;
}

interface OpenAiModelItem {
  id?: string;
}

interface OpenAiModelsResponse {
  data?: OpenAiModelItem[];
}

interface OllamaTagItem {
  name?: string;
}

interface OllamaTagsResponse {
  models?: OllamaTagItem[];
}

interface OpenAiChatResponse {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    thoughts_tokens?: number;
    total_tokens?: number;
  };
}

interface CircuitEntry {
  failures: number;
  openUntilMs: number;
}

interface ProbeCacheEntry {
  expiresAtMs: number;
  results: EndpointProbeResult[];
}

const DEFAULT_PROBE_TIMEOUT_MS = 350;
const DEFAULT_PROBE_CACHE_TTL_MS = 5_000;
const LOCAL_BREAKER_COOLDOWN_MS = 15_000;
const CLOUD_BREAKER_COOLDOWN_MS = 30_000;

const BOILERPLATE_MARKERS = [
  "LIVE_GROUNDING_CONTEXT:",
  "Safety & Grounding Rules:",
  "Respond ONLY with valid JSON",
] as const;

const REASONING_RE =
  /(legal|statute|c\.r\.s\.|contract|audit|architecture|trade-?off|proof|theorem|strategy|game theory|compare|analyze|forensic|bad faith|settlement|root cause|deep dive|plan)/i;
const CODING_RE =
  /(```|traceback|stack trace|refactor|debug|pytest|unittest|typescript|javascript|python|rust|sql|regex|dockerfile|endpoint|function|class |def |async |import |compile|syntaxerror)/i;
const LITE_RE =
  /(classify|categorize|extract|label|sentiment|yes or no|true or false|summarize in one|tag )/i;

const probeCache = new Map<string, ProbeCacheEntry>();
const inflightProbes = new Map<string, Promise<EndpointProbeResult[]>>();
const circuitBreakers = new Map<SmartTier, CircuitEntry>();

function stripSystemBoilerplate(system?: string): string {
  if (!system) return "";
  let cleaned = system;
  for (const marker of BOILERPLATE_MARKERS) {
    const idx = cleaned.indexOf(marker);
    if (idx !== -1) {
      cleaned = cleaned.slice(0, idx);
    }
  }
  return cleaned.trim();
}

export function classifyTask(
  prompt: string,
  multimodal = false,
  system?: string,
): ResolvedTaskProfile {
  if (multimodal) return "multimodal";
  const promptText = (prompt || "").trim();
  if (promptText.length > 0) {
    const promptLower = promptText.toLowerCase();
    if (REASONING_RE.test(promptLower)) return "reasoning";
    if (CODING_RE.test(promptLower)) return "coding";
    if (promptText.length <= 220 && LITE_RE.test(promptLower)) {
      return "lightweight";
    }
    return "general";
  }
  const sysClean = stripSystemBoilerplate(system).toLowerCase();
  if (sysClean) {
    if (REASONING_RE.test(sysClean)) return "reasoning";
    if (CODING_RE.test(sysClean)) return "coding";
  }
  return "general";
}

export function resolveGeminiModel(task: ResolvedTaskProfile): string {
  switch (task) {
    case "reasoning":
      return process.env.GOOGLE_GEMINI_PRO_MODEL || "gemini-4-carbon";
    case "coding":
      return process.env.GOOGLE_GEMINI_CODE_MODEL || "gemini-4-neon";
    case "lightweight":
      return process.env.GOOGLE_GEMINI_LITE_MODEL || "gemini-3.5-flash-lite";
    default:
      return process.env.GOOGLE_GEMINI_MODEL || "gemini-4-hydrogen";
  }
}

export function selectLoadedModel(
  models: readonly string[],
  task: ResolvedTaskProfile,
  fallback = "",
): string {
  const clean = models.map((m) => m.trim()).filter((m) => m.length > 0);
  if (clean.length === 0) return fallback;

  const patterns: ReadonlyArray<readonly [RegExp, number]> =
    task === "coding"
      ? [
          [/coder|codestral|devstral/i, 50],
          [/qwen4/i, 40],
          [/qwen3\.?8/i, 30],
          [/deepseek/i, 20],
        ]
      : task === "reasoning"
        ? [
            [/qwen3\.?8/i, 50],
            [/122b/i, 48],
            [/deepseek-r1/i, 46],
            [/27b|35b/i, 40],
            [/qwen4/i, 30],
          ]
        : task === "multimodal"
          ? [[/gemma-?4|vision|\bvl\b|llava/i, 50]]
          : [
              [/qwen4/i, 50],
              [/fp8|flash/i, 40],
              [/35b|qwen3\.?6/i, 30],
            ];

  let bestModel = clean[0];
  let bestScore = -1;
  for (const candidate of clean) {
    let score = 0;
    for (const [pattern, weight] of patterns) {
      if (pattern.test(candidate) && weight > score) {
        score = weight;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestModel = candidate;
    }
  }
  return bestModel;
}

export function clearSmartRouterCache(): void {
  probeCache.clear();
  inflightProbes.clear();
  circuitBreakers.clear();
}

function isCircuitOpen(tier: SmartTier): boolean {
  const entry = circuitBreakers.get(tier);
  if (!entry || entry.openUntilMs <= 0) return false;
  if (Date.now() < entry.openUntilMs) return true;
  circuitBreakers.set(tier, { failures: 0, openUntilMs: 0 });
  return false;
}

function recordCircuitSuccess(tier: SmartTier): void {
  circuitBreakers.set(tier, { failures: 0, openUntilMs: 0 });
}

function recordCircuitFailure(tier: SmartTier): void {
  const threshold = tier === "gemini_cloud" ? 2 : 1;
  const cooldownMs =
    tier === "gemini_cloud" ? CLOUD_BREAKER_COOLDOWN_MS : LOCAL_BREAKER_COOLDOWN_MS;
  const prev = circuitBreakers.get(tier) ?? { failures: 0, openUntilMs: 0 };
  const failures = prev.failures + 1;
  const openUntilMs = failures >= threshold ? Date.now() + cooldownMs : 0;
  circuitBreakers.set(tier, { failures, openUntilMs });
}

async function fetchJson(
  url: string,
  init: RequestInit,
  timeoutMs = 60_000,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    }
    return (await res.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

interface EndpointTarget {
  tier: Exclude<SmartTier, "gemini_cloud">;
  baseUrl: string;
  defaultModel: string;
}

function resolveConfiguredEndpoints(task: ResolvedTaskProfile): EndpointTarget[] {
  const specs: Array<{
    tier: Exclude<SmartTier, "gemini_cloud">;
    rawUrl: string | undefined;
    defaultModel: string;
  }> = [
    {
      tier: "custom_gateway",
      rawUrl: process.env.SMART_LLM_BASE_URL,
      defaultModel: resolveGeminiModel(task),
    },
    {
      tier: "google_metal",
      rawUrl: process.env.GOOGLE_METAL_URL,
      defaultModel: "Qwen/Qwen4-35B-A3B-FP8",
    },
    {
      tier: "local_mlx",
      rawUrl: process.env.LOCAL_MLX_URL,
      defaultModel: "local-qwen36",
    },
    {
      tier: "local_ollama",
      rawUrl: process.env.OLLAMA_BASE_URL,
      defaultModel: "deepseek-r1:8b",
    },
  ];
  const configured: EndpointTarget[] = [];
  for (const s of specs) {
    const trimmed = (s.rawUrl || "").trim().replace(/\/+$/, "");
    if (trimmed) {
      configured.push({
        tier: s.tier,
        baseUrl: trimmed,
        defaultModel: s.defaultModel,
      });
    }
  }
  return configured;
}

function buildProbeUrl(ep: EndpointTarget): string {
  if (ep.tier === "local_ollama") {
    const root = ep.baseUrl.endsWith("/v1") ? ep.baseUrl.slice(0, -3) : ep.baseUrl;
    return `${root.replace(/\/+$/, "")}/api/tags`;
  }
  return `${ep.baseUrl}/models`;
}

function extractProbeModels(ep: EndpointTarget, raw: unknown): string[] {
  if (!raw || typeof raw !== "object") return [];
  if (ep.tier === "local_ollama") {
    const obj = raw as OllamaTagsResponse;
    if (Array.isArray(obj.models)) {
      return obj.models
        .map((m) => (typeof m?.name === "string" ? m.name.trim() : ""))
        .filter((m) => m.length > 0);
    }
  }
  const openaiObj = raw as OpenAiModelsResponse;
  if (Array.isArray(openaiObj.data)) {
    return openaiObj.data
      .map((m) => (typeof m?.id === "string" ? m.id.trim() : ""))
      .filter((m) => m.length > 0);
  }
  return [];
}

export async function probeEndpointsParallel(
  options: {
    timeoutMs?: number;
    cacheTtlMs?: number;
    forceProbe?: boolean;
    task?: ResolvedTaskProfile;
  } = {},
): Promise<EndpointProbeResult[]> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
  const cacheTtlMs = options.cacheTtlMs ?? DEFAULT_PROBE_CACHE_TTL_MS;
  const task = options.task ?? "general";
  const targets = resolveConfiguredEndpoints(task);
  if (targets.length === 0) return [];

  const cacheKey = targets.map((t) => `${t.tier}:${t.baseUrl}`).join("|");
  if (!options.forceProbe && cacheTtlMs > 0) {
    const cached = probeCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAtMs) {
      return cached.results.map((item) => ({
        ...item,
        selectedModel: selectLoadedModel(item.models, task, item.selectedModel),
        probeMs: 0,
        cacheHit: true,
      }));
    }
  }

  const existing = inflightProbes.get(cacheKey);
  if (existing) {
    const awaited = await existing;
    return awaited.map((item) => ({
      ...item,
      selectedModel: selectLoadedModel(item.models, task, item.selectedModel),
      probeMs: 0,
      cacheHit: true,
    }));
  }

  const runPromise = (async (): Promise<EndpointProbeResult[]> => {
    const started = Date.now();
    const settled = await Promise.allSettled(
      targets.map(async (ep): Promise<EndpointProbeResult> => {
        try {
          const raw = await fetchJson(buildProbeUrl(ep), { method: "GET" }, timeoutMs);
          const models = extractProbeModels(ep, raw);
          const selectedModel = selectLoadedModel(models, task, ep.defaultModel);
          return {
            tier: ep.tier,
            baseUrl: ep.baseUrl,
            available: models.length > 0,
            models,
            selectedModel,
            probeMs: Math.max(0, Date.now() - started),
            cacheHit: false,
          };
        } catch {
          return {
            tier: ep.tier,
            baseUrl: ep.baseUrl,
            available: false,
            models: [],
            selectedModel: ep.defaultModel,
            probeMs: Math.max(0, Date.now() - started),
            cacheHit: false,
          };
        }
      }),
    );

    const results = settled.map((item, idx) =>
      item.status === "fulfilled"
        ? item.value
        : {
            tier: targets[idx].tier,
            baseUrl: targets[idx].baseUrl,
            available: false,
            models: [],
            selectedModel: targets[idx].defaultModel,
            probeMs: Math.max(0, Date.now() - started),
            cacheHit: false,
          },
    );

    if (cacheTtlMs > 0) {
      probeCache.set(cacheKey, {
        expiresAtMs: Date.now() + cacheTtlMs,
        results,
      });
    }
    return results;
  })();

  inflightProbes.set(cacheKey, runPromise);
  try {
    return await runPromise;
  } finally {
    if (inflightProbes.get(cacheKey) === runPromise) {
      inflightProbes.delete(cacheKey);
    }
  }
}

function emitTelemetrySafe(
  callback: SmartTelemetryCallback | undefined,
  event: SmartTelemetryEvent,
): void {
  if (!callback) return;
  try {
    void Promise.resolve(callback(event)).catch(() => {});
  } catch {
    // Telemetry must never disrupt inference return paths.
  }
}

function normalizeGeminiUsage(meta?: GeminiUsageMetadata): SmartRouterUsage {
  const promptTokens = Number(meta?.promptTokenCount ?? 0) || 0;
  const completionTokens =
    Number(meta?.completionTokenCount ?? meta?.candidatesTokenCount ?? 0) || 0;
  const thoughtsTokens = Number(meta?.thoughtsTokenCount ?? 0) || 0;
  const rawTotal = Number(meta?.totalTokenCount ?? 0) || 0;
  const totalTokens =
    rawTotal > 0 ? rawTotal : promptTokens + completionTokens + thoughtsTokens;
  return { promptTokens, completionTokens, thoughtsTokens, totalTokens };
}

function normalizeOpenAiUsage(raw?: OpenAiChatResponse["usage"]): SmartRouterUsage {
  const promptTokens = Number(raw?.prompt_tokens ?? 0) || 0;
  const completionTokens = Number(raw?.completion_tokens ?? 0) || 0;
  const thoughtsTokens = Number(raw?.thoughts_tokens ?? 0) || 0;
  const rawTotal = Number(raw?.total_tokens ?? 0) || 0;
  const totalTokens =
    rawTotal > 0 ? rawTotal : promptTokens + completionTokens + thoughtsTokens;
  return { promptTokens, completionTokens, thoughtsTokens, totalTokens };
}

export async function smartGenerate(
  prompt: string,
  options: {
    task?: TaskProfile;
    system?: string;
    multimodal?: boolean;
    temperature?: number;
    maxTokens?: number;
    timeoutMs?: number;
    onTelemetry?: SmartTelemetryCallback;
  } = {},
): Promise<SmartRouterResult> {
  const started = Date.now();
  const task: ResolvedTaskProfile =
    options.task && options.task !== "auto"
      ? options.task
      : classifyTask(prompt, Boolean(options.multimodal), options.system);
  const messages: SmartChatMessage[] = [];
  if (options.system) messages.push({ role: "system", content: options.system });
  messages.push({ role: "user", content: prompt });

  const errors: string[] = [];
  let fallbackCount = 0;
  let totalProbeMs = 0;
  let anyCacheHit = false;

  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
  if (apiKey && !isCircuitOpen("gemini_cloud")) {
    const model = resolveGeminiModel(task);
    try {
      const generationConfig: Record<string, unknown> = {
        temperature: options.temperature ?? 0.2,
      };
      if (options.maxTokens) {
        generationConfig.maxOutputTokens = options.maxTokens;
      }
      if (task === "reasoning") {
        generationConfig.thinkingConfig = { thinkingLevel: "HIGH" };
      }
      const payload: Record<string, unknown> = {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig,
      };
      if (options.system) {
        payload.systemInstruction = { parts: [{ text: options.system }] };
      }
      const raw = (await fetchJson(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        options.timeoutMs ?? 60_000,
      )) as GeminiGenerateResponse;
      const parts = raw.candidates?.[0]?.content?.parts ?? [];
      const content = parts
        .filter((p) => !p.thought)
        .map((p) => p.text ?? "")
        .join("");
      const usage = normalizeGeminiUsage(raw.usageMetadata);
      const latencyMs = Math.max(0, Date.now() - started);
      recordCircuitSuccess("gemini_cloud");
      emitTelemetrySafe(options.onTelemetry, {
        taskProfile: task,
        tier: "gemini_cloud",
        model,
        status: "ok",
        latencyMs,
        probeMs: 0,
        fallbackCount: 0,
        cacheHit: false,
        usage,
      });
      return {
        content,
        tier: "gemini_cloud",
        model,
        latencyMs,
        probeMs: 0,
        fallbackCount: 0,
        cacheHit: false,
        usage,
      };
    } catch (err) {
      recordCircuitFailure("gemini_cloud");
      fallbackCount += 1;
      errors.push(`gemini_cloud: ${String(err)}`);
    }
  } else if (apiKey) {
    fallbackCount += 1;
    errors.push("gemini_cloud: circuit open");
  }

  const probed = await probeEndpointsParallel({
    task,
    timeoutMs: DEFAULT_PROBE_TIMEOUT_MS,
  });
  if (probed.length > 0) {
    totalProbeMs = Math.max(...probed.map((p) => p.probeMs));
    anyCacheHit = probed.some((p) => p.cacheHit);
  }

  const readyEndpoints = probed.filter((ep) => ep.available);
  const activeEndpoints = readyEndpoints.filter((ep) => !isCircuitOpen(ep.tier));
  const candidateEndpoints =
    activeEndpoints.length > 0 ? activeEndpoints : readyEndpoints.slice(0, 1);

  for (const ep of candidateEndpoints) {
    try {
      const chatUrl = ep.baseUrl.endsWith("/v1")
        ? `${ep.baseUrl}/chat/completions`
        : `${ep.baseUrl}/v1/chat/completions`;
      const raw = (await fetchJson(
        chatUrl,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${process.env.SMART_LLM_API_KEY || "local"}`,
          },
          body: JSON.stringify({
            model: ep.selectedModel,
            messages,
            temperature: options.temperature ?? 0.2,
            ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
          }),
        },
        options.timeoutMs ?? 60_000,
      )) as OpenAiChatResponse;
      const model = String(raw.model || ep.selectedModel);
      const usage = normalizeOpenAiUsage(raw.usage);
      const latencyMs = Math.max(0, Date.now() - started);
      recordCircuitSuccess(ep.tier);
      emitTelemetrySafe(options.onTelemetry, {
        taskProfile: task,
        tier: ep.tier,
        model,
        status: fallbackCount > 0 ? "fallback" : "ok",
        latencyMs,
        probeMs: totalProbeMs,
        fallbackCount,
        cacheHit: anyCacheHit,
        usage,
      });
      return {
        content: String(raw.choices?.[0]?.message?.content ?? ""),
        tier: ep.tier,
        model,
        latencyMs,
        probeMs: totalProbeMs,
        fallbackCount,
        cacheHit: anyCacheHit,
        usage,
      };
    } catch (err) {
      recordCircuitFailure(ep.tier);
      fallbackCount += 1;
      errors.push(`${ep.tier}: ${String(err)}`);
    }
  }

  emitTelemetrySafe(options.onTelemetry, {
    taskProfile: task,
    tier: "gemini_cloud",
    model: resolveGeminiModel(task),
    status: "error",
    latencyMs: Math.max(0, Date.now() - started),
    probeMs: totalProbeMs,
    fallbackCount,
    cacheHit: anyCacheHit,
    usage: { promptTokens: 0, completionTokens: 0, thoughtsTokens: 0, totalTokens: 0 },
    errorSummary: errors.join("; ").slice(0, 300),
  });

  throw new Error(
    `SmartRouter failed across all configured tiers: ${errors.join("; ") || "no reachable endpoints"}`,
  );
}
