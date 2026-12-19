import { randomUUID } from 'node:crypto';
import { getQueueToken } from '@nestjs/bullmq';
import {
  type INestApplication,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HttpExceptionFilter } from '../src/common/http-exception.filter.js';
import { AuthController } from '../src/modules/auth/auth.controller.js';
import { JwtAuthGuard, RolesGuard } from '../src/modules/auth/auth.guards.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { User } from '../src/modules/auth/entities/user.entity.js';
import { hashPassword } from '../src/modules/auth/password.util.js';
import { AgentRun } from '../src/modules/verifications/entities/agent-run.entity.js';
import { AuditLog } from '../src/modules/verifications/entities/audit-log.entity.js';
import { Verification } from '../src/modules/verifications/entities/verification.entity.js';
import { PdfParserService } from '../src/modules/verifications/pdf-parser.service.js';
import { VerificationEventsService } from '../src/modules/verifications/verification-events.service.js';
import { VerificationReviewService } from '../src/modules/verifications/verification-review.service.js';
import { VerificationsController } from '../src/modules/verifications/verifications.controller.js';
import {
  VERIFICATION_QUEUE_NAME,
  VerificationsService,
} from '../src/modules/verifications/verifications.service.js';

describe('Verifications & Auth HTTP Flow (e2e)', () => {
  let app: INestApplication<App>;

  const users = new Map<string, User>();
  const verifications = new Map<string, Verification>();
  const agentRuns: AgentRun[] = [];
  const auditLogs: AuditLog[] = [];
  const queuedJobs: Array<{ name: string; data: unknown }> = [];

  beforeAll(async () => {
    const reporterId = randomUUID();
    const editorId = randomUUID();

    users.set(reporterId, {
      id: reporterId,
      email: 'reporter@newsops.local',
      name: 'Repórter Redação',
      passwordHash: await hashPassword('Reporter123!'),
      role: 'REPORTER',
      createdAt: new Date(),
    });
    users.set(editorId, {
      id: editorId,
      email: 'editor@newsops.local',
      name: 'Editor-Chefe Redação',
      passwordHash: await hashPassword('Editor123!'),
      role: 'EDITOR',
      createdAt: new Date(),
    });

    const userRepo = {
      findOne: vi.fn(async ({ where }: { where: { email?: string; id?: string } }) => {
        for (const u of users.values()) {
          if (where.email && u.email === where.email) return u;
          if (where.id && u.id === where.id) return u;
        }
        return null;
      }),
    };

    const verificationRepo = {
      create: vi.fn((data: Partial<Verification>) => ({
        id: randomUUID(),
        status: 'QUEUED',
        overallLegalRisk: null,
        legalSummary: null,
        errorMessage: null,
        fileName: null,
        claims: [],
        legalFlags: [],
        agentRuns: [],
        auditLogs: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      })),
      save: vi.fn(async (entity: Verification) => {
        verifications.set(entity.id, entity);
        return entity;
      }),
      findOne: vi.fn(async ({ where }: { where: { id: string } }) => {
        const v = verifications.get(where.id);
        if (!v) return null;
        return Object.assign(v, {
          agentRuns: agentRuns.filter((r) => r.verificationId === v.id),
          auditLogs: auditLogs.filter((l) => l.verificationId === v.id),
        });
      }),
      exists: vi.fn(async ({ where }: { where: { id: string } }) =>
        verifications.has(where.id),
      ),
    };

    const auditRepo = {
      find: vi.fn(async ({ where }: { where: { verificationId: string } }) =>
        auditLogs.filter((l) => l.verificationId === where.verificationId),
      ),
    };

    const agentRunRepo = {
      find: vi.fn(async ({ where }: { where: { verificationId: string } }) =>
        agentRuns.filter((r) => r.verificationId === where.verificationId),
      ),
    };

    const fakeDataSource = {
      transaction: vi.fn(async (cb: (manager: unknown) => Promise<unknown>) => {
        const manager = {
          update: vi.fn(
            async (
              _entity: unknown,
              criteria: { id: string },
              patch: Partial<Verification>,
            ) => {
              const existing = verifications.get(criteria.id);
              if (existing) {
                Object.assign(existing, patch, { updatedAt: new Date() });
              }
              return { affected: existing ? 1 : 0 };
            },
          ),
          create: vi.fn((_entity: unknown, data: Partial<AuditLog>) => ({
            id: randomUUID(),
            createdAt: new Date(),
            ...data,
          })),
          save: vi.fn(async (_entity: unknown, record: AuditLog) => {
            auditLogs.push(record);
            return record;
          }),
        };
        return cb(manager);
      }),
    };

    const fakeQueue = {
      add: vi.fn(async (name: string, data: unknown) => {
        queuedJobs.push({ name, data });
        return { id: name };
      }),
    };

    const configValues: Record<string, string> = {
      JWT_SECRET: 'e2e-test-jwt-secret-with-at-least-32-chars',
      JWT_EXPIRES_IN: '1h',
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController, VerificationsController],
      providers: [
        {
          provide: ConfigService,
          useValue: { get: vi.fn((key: string) => configValues[key]) },
        },
        { provide: getRepositoryToken(User), useValue: userRepo },
        { provide: getRepositoryToken(Verification), useValue: verificationRepo },
        { provide: getRepositoryToken(AuditLog), useValue: auditRepo },
        { provide: getRepositoryToken(AgentRun), useValue: agentRunRepo },
        { provide: DataSource, useValue: fakeDataSource },
        { provide: getQueueToken(VERIFICATION_QUEUE_NAME), useValue: fakeQueue },
        {
          provide: PdfParserService,
          useValue: new PdfParserService(async () =>
            'Conteúdo extraído do PDF oficial da secretaria com mais de 20 caracteres.',
          ),
        },
        AuthService,
        VerificationEventsService,
        VerificationsService,
        VerificationReviewService,
        { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
        { provide: APP_FILTER, useClass: HttpExceptionFilter },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('runs the full auth, submission (text & PDF), RBAC review, audit, and telemetry flow', async () => {
    // 1. Unauthenticated request returns 401
    await request(app.getHttpServer()).get('/auth/me').expect(401);

    // 2. Invalid login returns 401
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'reporter@newsops.local', password: 'wrong' })
      .expect(401);

    // 3. Valid logins for REPORTER and EDITOR
    const repLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'reporter@newsops.local', password: 'Reporter123!' })
      .expect(200);
    const repToken = (repLogin.body as { accessToken: string }).accessToken;

    const edLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'editor@newsops.local', password: 'Editor123!' })
      .expect(200);
    const edToken = (edLogin.body as { accessToken: string }).accessToken;

    // 4. Invalid payload returns 400 (Zod StandardSchemaValidationPipe)
    await request(app.getHttpServer())
      .post('/verifications')
      .set('Authorization', `Bearer ${repToken}`)
      .send({ title: 'Ok', text: 'Curto' })
      .expect(400);

    // 5. Text submission returns 202 Accepted
    const createdText = await request(app.getHttpServer())
      .post('/verifications')
      .set('Authorization', `Bearer ${repToken}`)
      .send({
        title: 'Contradição sobre saneamento',
        text: 'O secretário Carlos Mendes afirmou hoje que sempre apoiou a privatização da companhia estadual de saneamento.',
      })
      .expect(202);

    const verificationId = (createdText.body as { id: string }).id;
    expect((createdText.body as { status: string }).status).toBe('QUEUED');
    expect(queuedJobs).toHaveLength(1);

    // 6. PDF upload rejects non-PDF (400) and accepts valid PDF (202)
    await request(app.getHttpServer())
      .post('/verifications/upload')
      .set('Authorization', `Bearer ${repToken}`)
      .attach('file', Buffer.from('plain text'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      })
      .expect(400);

    const createdPdf = await request(app.getHttpServer())
      .post('/verifications/upload')
      .set('Authorization', `Bearer ${repToken}`)
      .field('title', 'Release em PDF')
      .attach('file', Buffer.from('%PDF-1.4 mock'), {
        filename: 'release.pdf',
        contentType: 'application/pdf',
      })
      .expect(202);
    expect((createdPdf.body as { inputType: string }).inputType).toBe('PDF');

    // 7. Simulate completed multi-agent run with HIGH legal risk
    const stored = verifications.get(verificationId)!;
    Object.assign(stored, {
      status: 'AWAITING_REVIEW',
      overallLegalRisk: 'HIGH',
      legalSummary: 'Necessário ouvir o outro lado antes de publicar.',
      claims: [{ verdict: 'CONTRADICTED' }] as Verification['claims'],
      legalFlags: [{ severity: 'HIGH' }] as Verification['legalFlags'],
    });
    agentRuns.push({
      id: randomUUID(),
      verificationId,
      agentName: 'EXTRACTOR',
      model: 'gpt-4o-mini',
      status: 'SUCCESS',
      promptTokens: 150,
      completionTokens: 60,
      estimatedCostUsd: 0.000059,
      latencyMs: 320,
      toolCalls: [],
      errorMessage: null,
      createdAt: new Date(),
    } as AgentRun);

    // 8. REPORTER is blocked (403) from approving HIGH legal risk
    await request(app.getHttpServer())
      .post(`/verifications/${verificationId}/review`)
      .set('Authorization', `Bearer ${repToken}`)
      .send({ action: 'APPROVED', comment: 'Quero publicar' })
      .expect(403);

    // 9. EDITOR approves HIGH legal risk (200) and creates immutable audit log
    const reviewRes = await request(app.getHttpServer())
      .post(`/verifications/${verificationId}/review`)
      .set('Authorization', `Bearer ${edToken}`)
      .send({
        action: 'APPROVED',
        comment: 'Outro lado ouvido e incluído na matéria.',
      })
      .expect(200);
    expect((reviewRes.body as { status: string }).status).toBe('APPROVED');

    // 10. Audit trail & Telemetry endpoints return structured data
    const auditRes = await request(app.getHttpServer())
      .get(`/verifications/${verificationId}/audit`)
      .set('Authorization', `Bearer ${edToken}`)
      .expect(200);
    expect((auditRes.body as { logs: unknown[] }).logs).toHaveLength(1);

    const telemetryRes = await request(app.getHttpServer())
      .get(`/verifications/${verificationId}/telemetry`)
      .set('Authorization', `Bearer ${edToken}`)
      .expect(200);
    expect(
      (telemetryRes.body as { summary: { totalPromptTokens: number } }).summary
        .totalPromptTokens,
    ).toBe(150);
  });
});
