import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.decorators.js';
import type { AgentRun } from './entities/agent-run.entity.js';
import type { AuditLog } from './entities/audit-log.entity.js';
import type { Verification } from './entities/verification.entity.js';
import { VerificationEventsService } from './verification-events.service.js';
import { VerificationReviewService } from './verification-review.service.js';

const reporter: AuthUser = {
  id: 'u-rep',
  email: 'reporter@newsops.local',
  name: 'Repórter',
  role: 'REPORTER',
};

const editor: AuthUser = {
  id: 'u-ed',
  email: 'editor@newsops.local',
  name: 'Editor',
  role: 'EDITOR',
};

function makeVerification(overrides: Partial<Verification> = {}): Verification {
  return {
    id: 'ver-1',
    title: 'Pauta',
    inputType: 'TEXT',
    rawText: 'Texto',
    fileName: null,
    status: 'AWAITING_REVIEW',
    overallLegalRisk: 'HIGH',
    legalSummary: 'Risco alto de difamação',
    errorMessage: null,
    createdBy: reporter.id,
    claims: [{ verdict: 'CONTRADICTED' }] as Verification['claims'],
    legalFlags: [{ severity: 'HIGH' }] as Verification['legalFlags'],
    agentRuns: [],
    auditLogs: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as Verification;
}

describe('VerificationReviewService', () => {
  it('blocks REPORTER from approving a HIGH-risk verification with 403 Forbidden', async () => {
    const verRepo = {
      findOne: vi.fn().mockResolvedValue(makeVerification()),
    } as unknown as Repository<Verification>;

    const service = new VerificationReviewService(
      verRepo,
      {} as Repository<AuditLog>,
      {} as Repository<AgentRun>,
      {} as DataSource,
      new VerificationEventsService(),
    );

    await expect(
      service.submitReview(
        'ver-1',
        { action: 'APPROVED', comment: 'Quero publicar' },
        reporter,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks REPORTER from rejecting a verification with 403 Forbidden', async () => {
    const verRepo = {
      findOne: vi
        .fn()
        .mockResolvedValue(makeVerification({ overallLegalRisk: 'LOW' })),
    } as unknown as Repository<Verification>;

    const service = new VerificationReviewService(
      verRepo,
      {} as Repository<AuditLog>,
      {} as Repository<AgentRun>,
      {} as DataSource,
      new VerificationEventsService(),
    );

    await expect(
      service.submitReview(
        'ver-1',
        { action: 'REJECTED', comment: 'Rejeitar' },
        reporter,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows EDITOR to approve a HIGH-risk verification and appends an immutable audit log', async () => {
    const verRepo = {
      findOne: vi.fn().mockResolvedValue(makeVerification()),
    } as unknown as Repository<Verification>;

    const manager = {
      update: vi.fn().mockResolvedValue({ affected: 1 }),
      create: vi.fn((_entity: unknown, data: Record<string, unknown>) => ({
        id: 'audit-1',
        ...data,
      })),
      save: vi.fn(async (_entity: unknown, obj: unknown) => obj),
    };

    const dataSource = {
      transaction: vi.fn(
        async (cb: (em: typeof manager) => Promise<unknown>) => cb(manager),
      ),
    } as unknown as DataSource;

    const service = new VerificationReviewService(
      verRepo,
      {} as Repository<AuditLog>,
      {} as Repository<AgentRun>,
      dataSource,
      new VerificationEventsService(),
    );

    const result = await service.submitReview(
      'ver-1',
      { action: 'APPROVED', comment: 'Outro lado ouvido e incluído.' },
      editor,
    );

    expect(result.status).toBe('APPROVED');
    expect(manager.save).toHaveBeenCalledTimes(1);
    expect(result.auditLog).toMatchObject({
      actorId: editor.id,
      actorRole: 'EDITOR',
      action: 'APPROVED',
      aiSnapshot: expect.objectContaining({
        overallLegalRisk: 'HIGH',
        contradictedClaimsCount: 1,
      }),
    });
  });

  it('throws ConflictException when verification is not in a reviewable state', async () => {
    const verRepo = {
      findOne: vi
        .fn()
        .mockResolvedValue(makeVerification({ status: 'QUEUED' })),
    } as unknown as Repository<Verification>;

    const service = new VerificationReviewService(
      verRepo,
      {} as Repository<AuditLog>,
      {} as Repository<AgentRun>,
      {} as DataSource,
      new VerificationEventsService(),
    );

    await expect(
      service.submitReview(
        'ver-1',
        { action: 'APPROVED', comment: 'ok' },
        editor,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('aggregates telemetry totals across all agent runs', async () => {
    const verRepo = {
      exists: vi.fn().mockResolvedValue(true),
    } as unknown as Repository<Verification>;

    const runsRepo = {
      find: vi.fn().mockResolvedValue([
        {
          agentName: 'EXTRACTOR',
          promptTokens: 100,
          completionTokens: 50,
          estimatedCostUsd: 0.000045,
          latencyMs: 300,
        },
        {
          agentName: 'LEGAL_RISK',
          promptTokens: 200,
          completionTokens: 80,
          estimatedCostUsd: 0.000078,
          latencyMs: 500,
        },
      ]),
    } as unknown as Repository<AgentRun>;

    const service = new VerificationReviewService(
      verRepo,
      {} as Repository<AuditLog>,
      runsRepo,
      {} as DataSource,
      new VerificationEventsService(),
    );

    const telemetry = await service.getTelemetry('ver-1');

    expect(telemetry.summary).toEqual({
      totalPromptTokens: 300,
      totalCompletionTokens: 130,
      totalEstimatedCostUsd: 0.000123,
      totalLatencyMs: 800,
    });
    expect(telemetry.runs).toHaveLength(2);
  });
});
