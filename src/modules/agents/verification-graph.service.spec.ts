import { describe, expect, it, vi } from 'vitest';
import type { LangfuseTracingService } from './langfuse-tracing.service.js';
import type { ClaimExtractorNode } from './nodes/claim-extractor.node.js';
import type { EditorialMemoryNode } from './nodes/editorial-memory.node.js';
import type { LegalRiskNode } from './nodes/legal-risk.node.js';
import type { OfficialSourcesNode } from './nodes/official-sources.node.js';
import {
  VerificationGraphService,
  type VerificationPipelineStage,
} from './verification-graph.service.js';

describe('VerificationGraphService', () => {
  it('executes all 4 LangGraph nodes in order, emits stage callbacks, and flushes Langfuse', async () => {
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
      }),
    } as unknown as LegalRiskNode;

    const getCallbacks = vi.fn().mockReturnValue([]);
    const flush = vi.fn().mockResolvedValue(undefined);
    const langfuseTracing = {
      getCallbacks,
      flush,
    } as unknown as LangfuseTracingService;

    const stages: VerificationPipelineStage[] = [];
    const graphService = new VerificationGraphService(
      claimExtractor,
      editorialMemory,
      officialSources,
      legalRisk,
      langfuseTracing,
    );

    const finalState = await graphService.run(
      {
        verificationId: 'ver-1',
        userId: 'user-1',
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
    expect(finalState.legalRisk?.overallRisk).toBe('HIGH');
    expect(getCallbacks).toHaveBeenCalledWith({
      verificationId: 'ver-1',
      userId: 'user-1',
    });
    expect(flush).toHaveBeenCalledTimes(1);
  });
});
