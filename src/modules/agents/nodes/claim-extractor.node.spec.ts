import { describe, expect, it, vi } from 'vitest';
import type { VerificationGraphState } from '../graph/verification.state.js';
import type { AgentChatModel } from '../llm.provider.js';
import { ClaimExtractorNode } from './claim-extractor.node.js';

function createBaseState(): VerificationGraphState {
  return {
    verificationId: 'ver-1',
    title: 'Declaração do Secretário',
    rawText:
      'O secretário Carlos Mendes afirmou que sempre apoiou a privatização da companhia estadual de saneamento.',
    claims: [],
    claimAssessments: {},
    evidences: [],
    legalRisk: null,
  };
}

describe('ClaimExtractorNode', () => {
  it('extracts structured claims from raw text', async () => {
    const invoke = vi.fn().mockResolvedValue({
      claims: [
        {
          claimText:
            'Carlos Mendes afirmou que sempre apoiou a privatização da companhia estadual de saneamento.',
          category: 'POLITICS',
          entities: ['Carlos Mendes', 'Companhia Estadual de Saneamento'],
          dates: [],
          numbers: [],
          sourceQuote: 'sempre apoiou a privatização',
        },
      ],
    });

    const fastModel = {
      modelName: 'gpt-4o-mini',
      model: {
        withStructuredOutput: vi.fn().mockReturnValue({ invoke }),
      },
    } as unknown as AgentChatModel;

    const node = new ClaimExtractorNode(fastModel);
    const result = await node.execute(createBaseState());

    expect(result.claims).toHaveLength(1);
    expect(result.claims?.[0].category).toBe('POLITICS');
  });

  it('returns empty claims safely without crashing when LLM throws', async () => {
    const invoke = vi.fn().mockRejectedValue(new Error('OpenAI rate limit'));
    const fastModel = {
      modelName: 'gpt-4o-mini',
      model: {
        withStructuredOutput: vi.fn().mockReturnValue({ invoke }),
      },
    } as unknown as AgentChatModel;

    const node = new ClaimExtractorNode(fastModel);
    const result = await node.execute(createBaseState());

    expect(result.claims).toEqual([]);
  });
});
