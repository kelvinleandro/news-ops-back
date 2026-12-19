import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Queue } from 'bullmq';
import type { Repository } from 'typeorm';
import type { LegalRiskLevel } from '../agents/schemas/agent-outputs.schema.js';
import type { AuthUser } from '../auth/auth.decorators.js';
import {
  Verification,
  type VerificationStatus,
} from './entities/verification.entity.js';
import {
  PdfParserService,
  type UploadedPdfFile,
} from './pdf-parser.service.js';

export const VERIFICATION_QUEUE_NAME = 'verifications';
export const VERIFY_JOB_NAME = 'verify-newsroom';

export interface VerifyJobPayload {
  verificationId: string;
}

export interface ListVerificationsQuery {
  page: number;
  limit: number;
  status?: VerificationStatus;
  risk?: LegalRiskLevel;
}

@Injectable()
export class VerificationsService {
  constructor(
    @InjectRepository(Verification)
    private readonly verificationsRepository: Repository<Verification>,
    @InjectQueue(VERIFICATION_QUEUE_NAME)
    private readonly verificationQueue: Queue<VerifyJobPayload>,
    private readonly pdfParser: PdfParserService,
  ) {}

  async enqueueTextVerification(
    input: { title: string; text: string },
    user: AuthUser,
  ) {
    const verification = this.verificationsRepository.create({
      title: input.title,
      inputType: 'TEXT',
      rawText: input.text,
      fileName: null,
      status: 'QUEUED',
      createdBy: user.id,
    });

    const saved = await this.verificationsRepository.save(verification);
    await this.enqueueJob(saved.id);

    return {
      id: saved.id,
      title: saved.title,
      inputType: saved.inputType,
      status: saved.status,
      createdAt: saved.createdAt,
    };
  }

  async enqueuePdfVerification(
    title: string,
    file: UploadedPdfFile | undefined,
    user: AuthUser,
  ) {
    const extractedText = await this.pdfParser.extractTextFromPdf(file);
    const resolvedTitle =
      title.trim() ||
      file?.originalname.replace(/\.pdf$/i, '') ||
      'Verificação de PDF';

    const verification = this.verificationsRepository.create({
      title: resolvedTitle.slice(0, 200),
      inputType: 'PDF',
      rawText: extractedText,
      fileName: file?.originalname ?? null,
      status: 'QUEUED',
      createdBy: user.id,
    });

    const saved = await this.verificationsRepository.save(verification);
    await this.enqueueJob(saved.id);

    return {
      id: saved.id,
      title: saved.title,
      inputType: saved.inputType,
      fileName: saved.fileName,
      status: saved.status,
      createdAt: saved.createdAt,
    };
  }

  async listVerifications(query: ListVerificationsQuery) {
    const qb = this.verificationsRepository
      .createQueryBuilder('v')
      .select([
        'v.id',
        'v.title',
        'v.inputType',
        'v.fileName',
        'v.status',
        'v.overallLegalRisk',
        'v.createdBy',
        'v.createdAt',
        'v.updatedAt',
      ])
      .orderBy('v.createdAt', 'DESC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit);

    if (query.status) {
      qb.andWhere('v.status = :status', { status: query.status });
    }

    if (query.risk) {
      qb.andWhere('v.overallLegalRisk = :risk', { risk: query.risk });
    }

    const [items, total] = await qb.getManyAndCount();

    return {
      items,
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  async getVerificationById(id: string) {
    const verification = await this.verificationsRepository.findOne({
      where: { id },
      relations: {
        claims: { evidences: true },
        legalFlags: true,
        agentRuns: true,
        auditLogs: true,
      },
      order: {
        agentRuns: { createdAt: 'ASC' },
        auditLogs: { createdAt: 'ASC' },
      },
    });

    if (!verification) {
      throw new NotFoundException(`Verification "${id}" not found`);
    }

    const telemetrySummary = verification.agentRuns.reduce(
      (acc, run) => ({
        totalPromptTokens: acc.totalPromptTokens + run.promptTokens,
        totalCompletionTokens: acc.totalCompletionTokens + run.completionTokens,
        totalEstimatedCostUsd: Number(
          (acc.totalEstimatedCostUsd + run.estimatedCostUsd).toFixed(6),
        ),
        totalLatencyMs: acc.totalLatencyMs + run.latencyMs,
      }),
      {
        totalPromptTokens: 0,
        totalCompletionTokens: 0,
        totalEstimatedCostUsd: 0,
        totalLatencyMs: 0,
      },
    );

    return {
      id: verification.id,
      title: verification.title,
      inputType: verification.inputType,
      rawText: verification.rawText,
      fileName: verification.fileName,
      status: verification.status,
      overallLegalRisk: verification.overallLegalRisk,
      legalSummary: verification.legalSummary,
      errorMessage: verification.errorMessage,
      createdBy: verification.createdBy,
      claims: verification.claims,
      legalFlags: verification.legalFlags,
      agentRuns: verification.agentRuns,
      auditLogs: verification.auditLogs,
      createdAt: verification.createdAt,
      updatedAt: verification.updatedAt,
      telemetrySummary,
    };
  }

  private async enqueueJob(verificationId: string): Promise<void> {
    await this.verificationQueue.add(
      VERIFY_JOB_NAME,
      { verificationId },
      {
        jobId: `verify-${verificationId}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    );
  }
}
