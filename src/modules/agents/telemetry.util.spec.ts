import { describe, expect, it } from 'vitest';
import {
  buildAgentRunTelemetry,
  estimateModelCostUsd,
  extractTokenUsage,
} from './telemetry.util.js';

describe('telemetry.util', () => {
  it('calculates cost dynamically via @pydantic/genai-prices for supported models', () => {
    const miniCost = estimateModelCostUsd('gpt-4o-mini', 1_000_000, 1_000_000);
    const gpt4oCost = estimateModelCostUsd('gpt-4o', 1_000_000, 0);

    expect(miniCost).toBeGreaterThan(0);
    expect(gpt4oCost).toBeGreaterThan(miniCost);
  });

  it('returns 0 safely for unknown models or zero tokens', () => {
    expect(estimateModelCostUsd('non-existent-model-xyz', 1000, 1000)).toBe(0);
    expect(estimateModelCostUsd('gpt-4o-mini', 0, 0)).toBe(0);
  });

  it('extracts token usage from LangChain usage_metadata or response_metadata', () => {
    expect(
      extractTokenUsage({
        usage_metadata: { input_tokens: 120, output_tokens: 45 },
      }),
    ).toEqual({ promptTokens: 120, completionTokens: 45 });

    expect(
      extractTokenUsage({
        response_metadata: {
          tokenUsage: { promptTokens: 80, completionTokens: 20 },
        },
      }),
    ).toEqual({ promptTokens: 80, completionTokens: 20 });

    expect(extractTokenUsage(null)).toEqual({
      promptTokens: 0,
      completionTokens: 0,
    });
  });

  it('builds a structured AgentRunTelemetry record', () => {
    const startedAt = Date.now() - 50;
    const record = buildAgentRunTelemetry({
      agentName: 'EXTRACTOR',
      model: 'gpt-4o-mini',
      status: 'SUCCESS',
      startedAt,
      promptTokens: 500,
      completionTokens: 200,
    });

    expect(record.agentName).toBe('EXTRACTOR');
    expect(record.status).toBe('SUCCESS');
    expect(record.latencyMs).toBeGreaterThanOrEqual(45);
    expect(record.estimatedCostUsd).toBeGreaterThan(0);
    expect(record.toolCalls).toEqual([]);
  });
});
