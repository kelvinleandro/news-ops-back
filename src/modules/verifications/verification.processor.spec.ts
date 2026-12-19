import type { Job } from 'bullmq';
import type { DataSource, Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type {
  VerificationGraphCallbacks,
  VerificationGraphInput,
  VerificationGraphService,
} from '../agents/verification-graph.service.js';
import type { Verification } from './entities/verification.entity.js';
import { VerificationEventsService } from './verification-events.service.js';
import { VerificationProcessor } from './verification.processor.js';
import type { VerifyJobPayload } from './verifications.service.js';

describe('VerificationProcessor', () => {
  it('runs the LangGraph pipeline, persists claims/evidences/telemetry, and emits SSE events', async () => {
    const update = vi.fn().mockResolvedValue({ affected: 1 });
    const verificationsRepo = {
      findOne: vi.fn().mockResolvedValue({
        id: 'ver-1',
        title: 'Pauta Teste',
        rawText: 'Texto para verificação.',
      }),
      update,
    } as unknown as Repository<Verification>;

    const manager = {
      delete: vi.fn().mockResolvedValue({}),
      create: vi.fn((_entity: unknown, data: Record<string, unknown>) => ({
        id: 'generated-id',
        ...data,
      })),
      save: vi.fn(async (_entity: unknown, obj: unknown) => obj),
      update: vi.fn().mockResolvedValue({ affected: 1 }),
    };

    const dataSource = {
      transaction: vi.fn(
        async (cb: (em: typeof manager) => Promise<void>) => cb(manager),
      ),
    } as unknown as DataSource;

    const graphService = {
      run: vi.fn(
        async (
          _input: VerificationGraphInput,
          callbacks?: VerificationGraphCallbacks,
        ) => {
          await callbacks?.onStageChange?.(
            'EXTRACTING_CLAIMS',
            'Extraindo...',
          );
          await callbacks?.onStageChange?.(
            'ASSESSING_LEGAL_RISK',
            'Risco jurídico...',
          );
          return {
            verificationId: 'ver-1',
            title: 'Pauta Teste',
            rawText: 'Texto para verificação.',
            claims: [
              {
                claimText: 'Afirmação factual 1',
                category: 'POLITICS',
                entities: ['Carlos Mendes'],
                dates: [],
                numbers: [],
                sourceQuote: 'quote',
              },
            ],
            claimAssessments: {
              0: {
                claimIndex: 0,
                verdict: 'CONTRADICTED',
                confidence: 0.9,
                summary: 'Contradição encontrada no acervo.',
              },
            },
            evidences: [
              {
                claimIndex: 0,
                sourceType: 'EDITORIAL_ARCHIVE',
                sourceName: 'Matéria 2024',
                sourceRef: 'https://acervo.newsops.local/1',
                excerpt: 'Trecho do acervo',
                supportsClaim: false,
                contradictionDetected: true,
              },
            ],
            legalRisk: {
              overallRisk: 'HIGH',
              summary: 'Necessário ouvir o outro lado.',
              flags: [
                {
                  excerpt: 'Trecho',
                  riskType: 'MISSING_RIGHT_OF_REPLY',
                  severity: 'HIGH',
                  reason: 'Sem resposta do citado.',
                  requiresRightOfReply: true,
                },
              ],
            },
            agentRuns: [
              {
                agentName: 'EXTRACTOR',
                model: 'gpt-4o-mini',
                status: 'SUCCESS',
                promptTokens: 100,
                completionTokens: 50,
                estimatedCostUsd: 0.000045,
                latencyMs: 25,
                toolCalls: [],
              },
            ],
          };
        },
      ),
    } as unknown as VerificationGraphService;

    const eventsService = new VerificationEventsService();
    const emitSpy = vi.spyOn(eventsService, 'emit');

    const processor = new VerificationProcessor(
      verificationsRepo,
      dataSource,
      graphService,
      eventsService,
    );

    await processor.process({
      id: 'job-1',
      data: { verificationId: 'ver-1' },
    } as Job<VerifyJobPayload>);

    expect(manager.save).toHaveBeenCalledTimes(4);
    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'ver-1' },
      expect.objectContaining({
        status: 'AWAITING_REVIEW',
        overallLegalRisk: 'HIGH',
      }),
    );
    expect(emitSpy).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'EXTRACTING_CLAIMS' }),
    );
    expect(emitSpy).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'AWAITING_REVIEW' }),
    );
  });

  it('marks verification as FAILED and emits FAILED SSE event when graph throws', async () => {
    const update = vi.fn().mockResolvedValue({ affected: 1 });
    const verificationsRepo = {
      findOne: vi.fn().mockResolvedValue({
        id: 'ver-2',
        title: 'Erro Teste',
        rawText: 'Texto qualquer.',
      }),
      update,
    } as unknown as Repository<Verification>;

    const graphService = {
      run: vi.fn().mockRejectedValue(new Error('OpenAI unreachable')),
    } as unknown as VerificationGraphService;

    const eventsService = new VerificationEventsService();
    const emitSpy = vi.spyOn(eventsService, 'emit');

    const processor = new VerificationProcessor(
      verificationsRepo,
      {} as DataSource,
      graphService,
      eventsService,
    );

    await expect(
      processor.process({
        id: 'job-2',
        data: { verificationId: 'ver-2' },
      } as Job<VerifyJobPayload>),
    ).rejects.toThrow('OpenAI unreachable');

    expect(update).toHaveBeenCalledWith(
      { id: 'ver-2' },
      { status: 'FAILED', errorMessage: 'OpenAI unreachable' },
    );
    expect(emitSpy).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'FAILED' }),
    );
  });
});
