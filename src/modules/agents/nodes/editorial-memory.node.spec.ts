import { describe, expect, it, vi } from 'vitest';
import type { ArchiveService } from '../../archive/archive.service.js';
import type { VerificationGraphState } from '../graph/verification.state.js';
import type { AgentChatModel } from '../llm.provider.js';
import { EditorialMemoryNode } from './editorial-memory.node.js';

function createStateWithClaim(): VerificationGraphState {
  return {
    verificationId: 'ver-1',
    title: 'Privatização do Saneamento',
    rawText: 'Carlos Mendes disse que sempre apoiou a privatização.',
    claims: [
      {
        claimText:
          'Carlos Mendes disse que sempre apoiou a privatização do saneamento.',
        category: 'POLITICS',
        entities: ['Carlos Mendes'],
        dates: [],
        numbers: [],
        sourceQuote: 'sempre apoiou a privatização',
      },
    ],
    claimAssessments: {},
    evidences: [],
    legalRisk: null,
    agentRuns: [],
  };
}

describe('EditorialMemoryNode', () => {
  it('returns INSUFFICIENT_EVIDENCE without calling LLM when archive has no relevant hits', async () => {
    const archiveService = {
      searchSimilar: vi.fn().mockResolvedValue([]),
    } as unknown as ArchiveService;

    const withStructuredOutput = vi.fn();
    const fastModel = {
      modelName: 'gpt-4o-mini',
      model: { withStructuredOutput },
    } as unknown as AgentChatModel;

    const node = new EditorialMemoryNode(fastModel, archiveService);
    const result = await node.execute(createStateWithClaim());

    expect(withStructuredOutput).not.toHaveBeenCalled();
    expect(result.claimAssessments?.[0].verdict).toBe('INSUFFICIENT_EVIDENCE');
    expect(result.agentRuns?.[0].status).toBe('SUCCESS');
    expect(result.agentRuns?.[0].toolCalls).toHaveLength(1);
  });

  it('detects historical contradiction and cites the exact archive article', async () => {
    const archiveService = {
      searchSimilar: vi.fn().mockResolvedValue([
        {
          articleId: 'art-2024',
          title: 'Secretário Carlos Mendes descarta privatização até 2028',
          url: 'https://acervo.newsops.local/2024/carlos-mendes',
          author: 'Mariana Costa',
          publishedAt: '2024-03-14T15:30:00.000Z',
          chunkIndex: 0,
          excerpt: 'Sou totalmente contra a privatização do saneamento básico.',
          similarityScore: 0.91,
        },
      ]),
    } as unknown as ArchiveService;

    const invoke = vi.fn().mockResolvedValue({
      parsed: {
        assessments: [
          {
            claimIndex: 0,
            verdict: 'CONTRADICTED',
            confidence: 0.95,
            contradictionDetected: true,
            summary:
              'Em março de 2024, o secretário afirmou ser totalmente contra a privatização.',
            citedArticleIds: ['art-2024'],
          },
        ],
      },
      raw: { usage_metadata: { input_tokens: 220, output_tokens: 90 } },
    });

    const fastModel = {
      modelName: 'gpt-4o-mini',
      model: { withStructuredOutput: vi.fn().mockReturnValue({ invoke }) },
    } as unknown as AgentChatModel;

    const node = new EditorialMemoryNode(fastModel, archiveService);
    const result = await node.execute(createStateWithClaim());

    expect(result.claimAssessments?.[0].verdict).toBe('CONTRADICTED');
    expect(result.evidences).toHaveLength(1);
    expect(result.evidences?.[0]).toMatchObject({
      sourceType: 'EDITORIAL_ARCHIVE',
      sourceRef: 'https://acervo.newsops.local/2024/carlos-mendes',
      supportsClaim: false,
      contradictionDetected: true,
    });
    expect(result.agentRuns?.[0].promptTokens).toBe(220);
  });
});
