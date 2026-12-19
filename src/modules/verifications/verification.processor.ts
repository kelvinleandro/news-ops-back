import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Job } from 'bullmq';
import { DataSource, type Repository } from 'typeorm';
import { VerificationGraphService } from '../agents/verification-graph.service.js';
import { AgentRun } from './entities/agent-run.entity.js';
import { Claim } from './entities/claim.entity.js';
import { Evidence } from './entities/evidence.entity.js';
import { LegalFlag } from './entities/legal-flag.entity.js';
import {
  Verification,
  type VerificationStatus,
} from './entities/verification.entity.js';
import { VerificationEventsService } from './verification-events.service.js';
import {
  VERIFICATION_QUEUE_NAME,
  type VerifyJobPayload,
} from './verifications.service.js';

@Processor(VERIFICATION_QUEUE_NAME)
export class VerificationProcessor extends WorkerHost {
  private readonly logger = new Logger(VerificationProcessor.name);

  constructor(
    @InjectRepository(Verification)
    private readonly verificationsRepository: Repository<Verification>,
    private readonly dataSource: DataSource,
    private readonly graphService: VerificationGraphService,
    private readonly eventsService: VerificationEventsService,
  ) {
    super();
  }

  async process(job: Job<VerifyJobPayload>): Promise<void> {
    const { verificationId } = job.data;
    const verification = await this.verificationsRepository.findOne({
      where: { id: verificationId },
    });

    if (!verification) {
      this.logger.warn(
        `Skipping BullMQ job ${job.id}: verification "${verificationId}" not found`,
      );
      return;
    }

    try {
      const finalState = await this.graphService.run(
        {
          verificationId: verification.id,
          title: verification.title,
          rawText: verification.rawText,
        },
        {
          onStageChange: async (stage, message) => {
            await this.updateStatus(verification.id, stage, message);
          },
        },
      );

      await this.dataSource.transaction(async (manager) => {
        // Idempotent cleanup in case BullMQ retries a previously interrupted attempt
        await manager.delete(Claim, { verificationId: verification.id });
        await manager.delete(LegalFlag, { verificationId: verification.id });
        await manager.delete(AgentRun, { verificationId: verification.id });

        const savedClaims: Claim[] = [];
        for (let i = 0; i < finalState.claims.length; i += 1) {
          const extracted = finalState.claims[i];
          const assessment = finalState.claimAssessments[i];

          const claimEntity = manager.create(Claim, {
            verificationId: verification.id,
            claimText: extracted.claimText,
            category: extracted.category,
            entities: extracted.entities,
            verdict: assessment?.verdict ?? 'INSUFFICIENT_EVIDENCE',
            confidence: assessment?.confidence ?? 0,
            summary: assessment?.summary ?? '',
          });

          const savedClaim = await manager.save(Claim, claimEntity);
          savedClaims.push(savedClaim);
        }

        for (const evidence of finalState.evidences) {
          const targetClaim = savedClaims[evidence.claimIndex];
          if (!targetClaim) continue;

          const evidenceEntity = manager.create(Evidence, {
            claimId: targetClaim.id,
            sourceType: evidence.sourceType,
            sourceName: evidence.sourceName,
            sourceRef: evidence.sourceRef,
            excerpt: evidence.excerpt,
            supportsClaim: evidence.supportsClaim,
            contradictionDetected: evidence.contradictionDetected,
            metadata: evidence.metadata ?? {},
          });
          await manager.save(Evidence, evidenceEntity);
        }

        const flags = finalState.legalRisk?.flags ?? [];
        for (const flag of flags) {
          const flagEntity = manager.create(LegalFlag, {
            verificationId: verification.id,
            excerpt: flag.excerpt,
            riskType: flag.riskType,
            severity: flag.severity,
            reason: flag.reason,
            requiresRightOfReply: flag.requiresRightOfReply,
          });
          await manager.save(LegalFlag, flagEntity);
        }

        for (const run of finalState.agentRuns) {
          const runEntity = manager.create(AgentRun, {
            verificationId: verification.id,
            agentName: run.agentName,
            model: run.model,
            status: run.status,
            promptTokens: run.promptTokens,
            completionTokens: run.completionTokens,
            estimatedCostUsd: run.estimatedCostUsd,
            latencyMs: run.latencyMs,
            toolCalls: run.toolCalls,
            errorMessage: run.errorMessage ?? null,
          });
          await manager.save(AgentRun, runEntity);
        }

        await manager.update(
          Verification,
          { id: verification.id },
          {
            status: 'AWAITING_REVIEW',
            overallLegalRisk: finalState.legalRisk?.overallRisk ?? 'LOW',
            legalSummary: finalState.legalRisk?.summary ?? null,
            errorMessage: null,
          },
        );
      });

      this.eventsService.emit({
        verificationId: verification.id,
        status: 'AWAITING_REVIEW',
        message: 'Apuração concluída. Aguardando revisão humana.',
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Verification "${verification.id}" failed: ${errorMessage}`,
      );

      await this.verificationsRepository.update(
        { id: verification.id },
        { status: 'FAILED', errorMessage },
      );

      this.eventsService.emit({
        verificationId: verification.id,
        status: 'FAILED',
        message: `Falha no processamento: ${errorMessage}`,
        timestamp: new Date().toISOString(),
      });

      throw error;
    }
  }

  private async updateStatus(
    verificationId: string,
    status: VerificationStatus,
    message: string,
  ): Promise<void> {
    await this.verificationsRepository.update({ id: verificationId }, { status });
    this.eventsService.emit({
      verificationId,
      status,
      message,
      timestamp: new Date().toISOString(),
    });
  }
}
