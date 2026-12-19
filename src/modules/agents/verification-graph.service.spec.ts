import { describe, expect, it, vi } from 'vitest';
import type { ClaimExtractorNode } from './nodes/claim-extractor.node.js';
import type { EditorialMemoryNode } from './nodes/editorial-memory.node.js';
import type { LegalRiskNode } from './nodes/legal-risk.node.js';
import type { OfficialSourcesNode } from './nodes/official-sources.node.js';
import {
  VerificationGraphService,
  type VerificationPipelineStage,
} from './verification-graph.service.js';

describe('VerificationGraphService', () => {
  it('executes all 4 LangGraph nodes in order, emits stage callbacks, and aggregates state', async () => {
    const claimExtractor = {
      execute: vi.fn().mockResolvedValue({
        claims: [
          {
            claimText: 'Carlos Mendes disse que sempre apoiou a privatização.',
            category: 'POLITICS',
            entities: ['Carlos Mendes'],
            dates: [],
            numbers: [],
            sourceQuote: 'sempre apoiou a privatização',
          },
        ],
        agentRuns: [
          {
            agentName: 'EXTRACTOR',
            model: 'gpt-4o-mini',
            status: 'SUCCESS',
            promptTokens: 100,
            completionTokens: 50,
            estimatedCostUsd: 0.000045,
            latencyMs: 12,
            toolCalls: [],
          },
        ],
      }),
    } as unknown as ClaimExtractorNode;

    const editorialMemory = {
      execute: vi.fn().mockResolvedValue({
        claimAssessments: {
          0: {
            claimIndex: 0,
            verdict: 'CONTRADICTED',
            confidence: 0.94,
            summary: 'Em 2024 declarou ser totalmente contra a privatização.',
          },
        },
        evidences: [
          {
            claimIndex: 0,
            sourceType: 'EDITORIAL_ARCHIVE',
            sourceName: 'Matéria de 2024',
            sourceRef: 'https://acervo.newsops.local/2024',
            excerpt: 'Sou totalmente contra a privatização.',
            supportsClaim: false,
            contradictionDetected: true,
          },
        ],
        agentRuns: [
          {
            agentName: 'EDITORIAL_MEMORY',
            model: 'gpt-4o-mini',
            status: 'SUCCESS',
            promptTokens: 200,
            completionTokens: 80,
            estimatedCostUsd: 0.000078,
            latencyMs: 35,
            toolCalls: [],
          },
        ],
      }),
    } as unknown as EditorialMemoryNode;

    const officialSources = {
      execute: vi.fn().mockResolvedValue({
        evidences: [
          {
            claimIndex: 0,
            sourceType: 'MCP_TOOL',
            sourceName: 'G1 (MCP)',
            sourceRef: 'https://g1.globo.com/exemplo',
            excerpt: 'Trecho recuperado via servidor MCP.',
            supportsClaim: false,
            contradictionDetected: true,
          },
        ],
        agentRuns: [
          {
            agentName: 'OFFICIAL_SOURCES',
            model: 'gpt-4o-mini',
            status: 'SUCCESS',
            promptTokens: 180,
            completionTokens: 70,
            estimatedCostUsd: 0.000069,
            latencyMs: 40,
            toolCalls: [
              {
                toolName: 'mcp__brazil_news__search',
                args: { query: 'Carlos Mendes' },
                ok: true,
                durationMs: 25,
              },
            ],
          },
        ],
      }),
    } as unknown as OfficialSourcesNode;

    const legalRisk = {
      execute: vi.fn().mockResolvedValue({
        legalRisk: {
          overallRisk: 'HIGH',
          summary: 'Acusação direta exige ouvir o citado antes de publicar.',
          flags: [
            {
              excerpt: 'sempre apoiou a privatização',
              riskType: 'MISSING_RIGHT_OF_REPLY',
              severity: 'HIGH',
              reason: 'Necessário ouvir o secretário sobre a contradição.',
              requiresRightOfReply: true,
            },
          ],
        },
        agentRuns: [
          {
            agentName: 'LEGAL_RISK',
            model: 'gpt-4o-mini',
            status: 'SUCCESS',
            promptTokens: 250,
            completionTokens: 90,
            estimatedCostUsd: 0.000091,
            latencyMs: 30,
            toolCalls: [],
          },
        ],
      }),
    } as unknown as LegalRiskNode;

    const stages: VerificationPipelineStage[] = [];
    const graphService = new VerificationGraphService(
      claimExtractor,
      editorialMemory,
      officialSources,
      legalRisk,
    );

    const finalState = await graphService.run(
      {
        verificationId: 'ver-1',
        title: 'Contradição sobre saneamento',
        rawText: 'Carlos Mendes disse que sempre apoiou a privatização.',
      },
      {
        onStageChange: (stage) => {
          stages.push(stage);
        },
      },
    );

    expect(stages).toEqual([
      'EXTRACTING_CLAIMS',
      'CHECKING_ARCHIVE',
      'CHECKING_OFFICIAL_SOURCES',
      'ASSESSING_LEGAL_RISK',
    ]);
    expect(finalState.claims).toHaveLength(1);
    expect(finalState.evidences).toHaveLength(2);
    expect(finalState.agentRuns).toHaveLength(4);
    expect(finalState.legalRisk?.overallRisk).toBe('HIGH');
  });
});
