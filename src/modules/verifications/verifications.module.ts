import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentsModule } from '../agents/agents.module.js';
import { AgentRun } from './entities/agent-run.entity.js';
import { AuditLog } from './entities/audit-log.entity.js';
import { Claim } from './entities/claim.entity.js';
import { Evidence } from './entities/evidence.entity.js';
import { LegalFlag } from './entities/legal-flag.entity.js';
import { Verification } from './entities/verification.entity.js';
import { PdfParserService } from './pdf-parser.service.js';
import { VerificationEventsService } from './verification-events.service.js';
import { VerificationProcessor } from './verification.processor.js';
import { VerificationReviewService } from './verification-review.service.js';
import { VerificationsController } from './verifications.controller.js';
import {
  VERIFICATION_QUEUE_NAME,
  VerificationsService,
} from './verifications.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Verification,
      Claim,
      Evidence,
      LegalFlag,
      AgentRun,
      AuditLog,
    ]),
    BullModule.registerQueue({
      name: VERIFICATION_QUEUE_NAME,
    }),
    AgentsModule,
  ],
  controllers: [VerificationsController],
  providers: [
    PdfParserService,
    VerificationEventsService,
    VerificationsService,
    VerificationReviewService,
    VerificationProcessor,
  ],
  exports: [VerificationsService],
})
export class VerificationsModule {}
