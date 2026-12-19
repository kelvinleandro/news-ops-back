import { calcPrice } from '@pydantic/genai-prices';

export type AgentName =
  | 'EXTRACTOR'
  | 'EDITORIAL_MEMORY'
  | 'OFFICIAL_SOURCES'
  | 'LEGAL_RISK';

export interface ToolCallTelemetry {
  toolName: string;
  args: Record<string, unknown>;
  ok: boolean;
  durationMs: number;
  error?: string;
}

export interface AgentRunTelemetry {
  agentName: AgentName;
  model: string;
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED';
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  toolCalls: ToolCallTelemetry[];
  errorMessage?: string;
}

export function estimateModelCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number,
  providerId = 'openai',
): number {
  const inputTokens = Math.max(0, promptTokens);
  const outputTokens = Math.max(0, completionTokens);

  if (inputTokens === 0 && outputTokens === 0) {
    return 0;
  }

  try {
    const result = calcPrice(
      {
        input_tokens: inputTokens,
        output_tokens: outputTokens,
      },
      model,
      { providerId },
    );

    if (!result) {
      return 0;
    }

    return Number(result.total_price.toFixed(6));
  } catch {
    return 0;
  }
}

export function extractTokenUsage(rawMessage: unknown): {
  promptTokens: number;
  completionTokens: number;
} {
  if (!rawMessage || typeof rawMessage !== 'object') {
    return { promptTokens: 0, completionTokens: 0 };
  }

  const record = rawMessage as Record<string, unknown>;
  const usageMeta = record.usage_metadata as
    | { input_tokens?: number; output_tokens?: number }
    | undefined;

  if (usageMeta && typeof usageMeta === 'object') {
    return {
      promptTokens: Number(usageMeta.input_tokens ?? 0),
      completionTokens: Number(usageMeta.output_tokens ?? 0),
    };
  }

  const responseMeta = record.response_metadata as
    | {
        tokenUsage?: { promptTokens?: number; completionTokens?: number };
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      }
    | undefined;

  const tokenUsage = responseMeta?.tokenUsage;
  if (tokenUsage) {
    return {
      promptTokens: Number(tokenUsage.promptTokens ?? 0),
      completionTokens: Number(tokenUsage.completionTokens ?? 0),
    };
  }

  const usage = responseMeta?.usage;
  if (usage) {
    return {
      promptTokens: Number(usage.prompt_tokens ?? 0),
      completionTokens: Number(usage.completion_tokens ?? 0),
    };
  }

  return { promptTokens: 0, completionTokens: 0 };
}

export function buildAgentRunTelemetry(params: {
  agentName: AgentName;
  model: string;
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED';
  startedAt: number;
  promptTokens?: number;
  completionTokens?: number;
  toolCalls?: ToolCallTelemetry[];
  errorMessage?: string;
}): AgentRunTelemetry {
  const promptTokens = params.promptTokens ?? 0;
  const completionTokens = params.completionTokens ?? 0;

  return {
    agentName: params.agentName,
    model: params.model,
    status: params.status,
    promptTokens,
    completionTokens,
    estimatedCostUsd: estimateModelCostUsd(
      params.model,
      promptTokens,
      completionTokens,
    ),
    latencyMs: Math.max(0, Date.now() - params.startedAt),
    toolCalls: params.toolCalls ?? [],
    ...(params.errorMessage ? { errorMessage: params.errorMessage } : {}),
  };
}
