import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, type Repository } from 'typeorm';
import type { AuthUser } from '../auth/auth.decorators.js';
import { AgentRun } from './entities/agent-run.entity.js';
import { type AuditAction, AuditLog } from './entities/audit-log.entity.js';
import {
  Verification,
  type VerificationStatus,
} from './entities/verification.entity.js';
import { VerificationEventsService } from './verification-events.service.js';

export interface SubmitReviewInput {
  action: AuditAction;
  comment: string;
}

const REVIEWABLE_STATUSES = new Set<VerificationStatus>([
  'AWAITING_REVIEW',
  'CHANGES_REQUESTED',
]);

@Injectable()
export class VerificationReviewService {
  constructor(
    @InjectRepository(Verification)
    private readonly verificationsRepository: Repository<Verification>,
    @InjectRepository(AuditLog)
    private readonly auditLogsRepository: Repository<AuditLog>,
    @InjectRepository(AgentRun)
    private readonly agentRunsRepository: Repository<AgentRun>,
    private readonly dataSource: DataSource,
    private readonly eventsService: VerificationEventsService,
  ) {}

  async submitReview(
    verificationId: string,
    input: SubmitReviewInput,
    user: AuthUser,
  ) {
    const verification = await this.verificationsRepository.findOne({
      where: { id: verificationId },
      relations: {
        claims: true,
        legalFlags: true,
      },
    });

    if (!verification) {
      throw new NotFoundException(`Verification "${verificationId}" not found`);
    }

    if (!REVIEWABLE_STATUSES.has(verification.status)) {
      throw new ConflictException(
        `Verification in status "${verification.status}" cannot be reviewed`,
      );
    }

    if (input.action === 'REJECTED' && user.role !== 'EDITOR') {
      throw new ForbiddenException(
        'Only an EDITOR can reject a verification',
      );
    }

    if (
      input.action === 'APPROVED' &&
      verification.overallLegalRisk === 'HIGH' &&
      user.role !== 'EDITOR'
    ) {
      throw new ForbiddenException(
        'Verifications with HIGH legal risk require EDITOR approval',
      );
    }

    const aiSnapshot = {
      previousStatus: verification.status,
      overallLegalRisk: verification.overallLegalRisk,
      legalSummary: verification.legalSummary,
      claimsCount: verification.claims.length,
      contradictedClaimsCount: verification.claims.filter(
        (c) => c.verdict === 'CONTRADICTED',
      ).length,
      legalFlagsCount: verification.legalFlags.length,
    };

    const humanDecision = {
      action: input.action,
      comment: input.comment,
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
    };

    const auditEntry = await this.dataSource.transaction(async (manager) => {
      await manager.update(
        Verification,
        { id: verification.id },
        { status: input.action },
      );

      const log = manager.create(AuditLog, {
        verificationId: verification.id,
        actorId: user.id,
        actorRole: user.role,
        action: input.action,
        aiSnapshot,
        humanDecision,
        comment: input.comment,
      });

      return manager.save(AuditLog, log);
    });

    this.eventsService.emit({
      verificationId: verification.id,
      status: input.action,
      message: `Decisão humana registrada por ${user.role}: ${input.action}`,
      timestamp: new Date().toISOString(),
    });

    return {
      verificationId: verification.id,
      status: input.action,
      auditLog: auditEntry,
    };
  }

  async getAuditTrail(verificationId: string) {
    await this.assertVerificationExists(verificationId);

    const logs = await this.auditLogsRepository.find({
      where: { verificationId },
      order: { createdAt: 'ASC' },
    });

    return {
      verificationId,
      logs,
    };
  }

  async getTelemetry(verificationId: string) {
    await this.assertVerificationExists(verificationId);

    const runs = await this.agentRunsRepository.find({
      where: { verificationId },
      order: { createdAt: 'ASC' },
    });

    const summary = runs.reduce(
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
      verificationId,
      summary,
      runs,
    };
  }

  private async assertVerificationExists(
    verificationId: string,
  ): Promise<void> {
    const exists = await this.verificationsRepository.exists({
      where: { id: verificationId },
    });
    if (!exists) {
      throw new NotFoundException(`Verification "${verificationId}" not found`);
    }
  }
}
