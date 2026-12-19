import { NotFoundException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.decorators.js';
import type { Verification } from './entities/verification.entity.js';
import type { PdfParserService } from './pdf-parser.service.js';
import {
  VerificationsService,
  type VerifyJobPayload,
  VERIFY_JOB_NAME,
} from './verifications.service.js';

const reporterUser: AuthUser = {
  id: 'user-reporter',
  email: 'reporter@newsops.local',
  name: 'Repórter',
  role: 'REPORTER',
};

describe('VerificationsService', () => {
  it('saves a QUEUED text verification and enqueues a BullMQ job', async () => {
    const saved = {
      id: 'ver-1',
      title: 'Pauta Saneamento',
      inputType: 'TEXT',
      status: 'QUEUED',
      createdAt: new Date(),
    };
    const repo = {
      create: vi.fn().mockReturnValue(saved),
      save: vi.fn().mockResolvedValue(saved),
    } as unknown as Repository<Verification>;

    const addJob = vi.fn().mockResolvedValue({ id: 'verify-ver-1' });
    const queue = { add: addJob } as unknown as Queue<VerifyJobPayload>;
    const pdfParser = {} as PdfParserService;

    const service = new VerificationsService(repo, queue, pdfParser);
    const result = await service.enqueueTextVerification(
      {
        title: 'Pauta Saneamento',
        text: 'Secretário afirmou que nunca foi contra a privatização.',
      },
      reporterUser,
    );

    expect(result.id).toBe('ver-1');
    expect(result.status).toBe('QUEUED');
    expect(addJob).toHaveBeenCalledWith(
      VERIFY_JOB_NAME,
      { verificationId: 'ver-1' },
      expect.objectContaining({ jobId: 'verify-ver-1', attempts: 3 }),
    );
  });

  it('extracts PDF text and enqueues a PDF verification', async () => {
    const saved = {
      id: 'ver-2',
      title: 'Relatório Oficial',
      inputType: 'PDF',
      fileName: 'relatorio.pdf',
      status: 'QUEUED',
      createdAt: new Date(),
    };
    const repo = {
      create: vi.fn().mockReturnValue(saved),
      save: vi.fn().mockResolvedValue(saved),
    } as unknown as Repository<Verification>;

    const addJob = vi.fn().mockResolvedValue({ id: 'verify-ver-2' });
    const queue = { add: addJob } as unknown as Queue<VerifyJobPayload>;
    const extractTextFromPdf = vi
      .fn()
      .mockResolvedValue('Texto extraído do PDF com mais de vinte caracteres.');
    const pdfParser = {
      extractTextFromPdf,
    } as unknown as PdfParserService;

    const service = new VerificationsService(repo, queue, pdfParser);
    const result = await service.enqueuePdfVerification(
      'Relatório Oficial',
      {
        mimetype: 'application/pdf',
        originalname: 'relatorio.pdf',
        size: 500,
        buffer: Buffer.from('%PDF-1.4'),
      },
      reporterUser,
    );

    expect(extractTextFromPdf).toHaveBeenCalledTimes(1);
    expect(result.fileName).toBe('relatorio.pdf');
    expect(addJob).toHaveBeenCalledTimes(1);
  });

  it('throws NotFoundException when verification does not exist', async () => {
    const repo = {
      findOne: vi.fn().mockResolvedValue(null),
    } as unknown as Repository<Verification>;

    const service = new VerificationsService(
      repo,
      {} as Queue<VerifyJobPayload>,
      {} as PdfParserService,
    );

    await expect(service.getVerificationById('missing-id')).rejects.toThrow(
      NotFoundException,
    );
  });
});
