import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  type MessageEvent,
  Param,
  Post,
  Query,
  Sse,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Observable } from 'rxjs';
import { z } from 'zod';
import { LEGAL_RISK_LEVELS } from '../agents/schemas/agent-outputs.schema.js';
import {
  type AuthUser,
  CurrentUser,
  Roles,
} from '../auth/auth.decorators.js';
import { AUDIT_ACTIONS } from './entities/audit-log.entity.js';
import { VERIFICATION_STATUSES } from './entities/verification.entity.js';
import {
  MAX_PDF_SIZE_BYTES,
  type UploadedPdfFile,
} from './pdf-parser.service.js';
import { VerificationEventsService } from './verification-events.service.js';
import { VerificationReviewService } from './verification-review.service.js';
import { VerificationsService } from './verifications.service.js';

const createVerificationSchema = z.object({
  title: z.string().min(3).max(200),
  text: z.string().min(20).max(50_000),
});

const listVerificationsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(VERIFICATION_STATUSES).optional(),
  risk: z.enum(LEGAL_RISK_LEVELS).optional(),
});

const reviewVerificationSchema = z.object({
  action: z.enum(AUDIT_ACTIONS),
  comment: z.string().max(2_000).default(''),
});

const uuidParamSchema = z.uuid();

type CreateVerificationBody = z.infer<typeof createVerificationSchema>;
type ListVerificationsQueryInput = z.infer<typeof listVerificationsSchema>;
type ReviewVerificationBody = z.infer<typeof reviewVerificationSchema>;

@ApiTags('Verifications')
@ApiBearerAuth()
@Controller('verifications')
export class VerificationsController {
  constructor(
    private readonly verificationsService: VerificationsService,
    private readonly reviewService: VerificationReviewService,
    private readonly eventsService: VerificationEventsService,
  ) {}

  @Post()
  @Roles('REPORTER', 'EDITOR')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Submit raw text for asynchronous multi-agent fact-checking',
  })
  @ApiResponse({ status: 202, description: 'Verification queued in BullMQ' })
  async create(
    @Body({ schema: createVerificationSchema }) body: CreateVerificationBody,
    @CurrentUser() user: AuthUser,
  ) {
    return this.verificationsService.enqueueTextVerification(body, user);
  }

  @Post('upload')
  @Roles('REPORTER', 'EDITOR')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_PDF_SIZE_BYTES },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        title: { type: 'string', example: 'Release Oficial Secretaria' },
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiOperation({
    summary: 'Upload a PDF document for asynchronous multi-agent fact-checking',
  })
  @ApiResponse({ status: 202, description: 'PDF parsed and verification queued' })
  @ApiResponse({ status: 400, description: 'Invalid or oversized PDF' })
  async uploadPdf(
    @UploadedFile() file: UploadedPdfFile | undefined,
    @Body('title') title: string | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.verificationsService.enqueuePdfVerification(
      title ?? '',
      file,
      user,
    );
  }

  @Get()
  @ApiOperation({ summary: 'List verifications with pagination and filters' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'status', required: false, enum: VERIFICATION_STATUSES })
  @ApiQuery({ name: 'risk', required: false, enum: LEGAL_RISK_LEVELS })
  async list(
    @Query({ schema: listVerificationsSchema })
    query: ListVerificationsQueryInput,
  ) {
    return this.verificationsService.listVerifications(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get full verification details, claims, evidences, legal flags, and telemetry summary',
  })
  async findOne(@Param('id', { schema: uuidParamSchema }) id: string) {
    return this.verificationsService.getVerificationById(id);
  }

  @Sse(':id/events')
  @ApiOperation({
    summary: 'Stream real-time verification stage progress via SSE',
  })
  async streamEvents(
    @Param('id', { schema: uuidParamSchema }) id: string,
  ): Promise<Observable<MessageEvent>> {
    const verification =
      await this.verificationsService.getVerificationById(id);

    return this.eventsService.subscribe(id, {
      verificationId: verification.id,
      status: verification.status,
      message: `Status atual: ${verification.status}`,
      timestamp: verification.updatedAt.toISOString(),
    });
  }

  @Post(':id/review')
  @Roles('REPORTER', 'EDITOR')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record Human-in-the-Loop editorial decision (HIGH risk requires EDITOR)',
  })
  @ApiResponse({ status: 200, description: 'Decision recorded in audit_logs' })
  @ApiResponse({ status: 403, description: 'Role not permitted for this action/risk' })
  @ApiResponse({ status: 409, description: 'Verification is not awaiting review' })
  async review(
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: reviewVerificationSchema }) body: ReviewVerificationBody,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reviewService.submitReview(id, body, user);
  }

  @Get(':id/audit')
  @ApiOperation({ summary: 'Get immutable audit trail (AI snapshot vs. human decisions)' })
  async audit(@Param('id', { schema: uuidParamSchema }) id: string) {
    return this.reviewService.getAuditTrail(id);
  }

  @Get(':id/telemetry')
  @ApiOperation({ summary: 'Get per-agent AI observability metrics (tokens, cost, latency, tool calls)' })
  async telemetry(@Param('id', { schema: uuidParamSchema }) id: string) {
    return this.reviewService.getTelemetry(id);
  }
}
