import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

export interface ErrorResponseBody {
  statusCode: number;
  error: string;
  message: string | string[];
  details?: Record<string, unknown>;
  timestamp: string;
  path: string;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const timestamp = new Date().toISOString();
    const path = request.url;

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        response.status(statusCode).json({
          statusCode,
          error: exception.name,
          message: exceptionResponse,
          timestamp,
          path,
        } satisfies ErrorResponseBody);
        return;
      }

      const responseObj = exceptionResponse as Record<string, unknown>;
      const { message, error, statusCode: _sc, ...rest } = responseObj;

      const body: ErrorResponseBody = {
        statusCode,
        error: typeof error === 'string' ? error : exception.name,
        message:
          typeof message === 'string' || Array.isArray(message)
            ? (message as string | string[])
            : exception.message,
        ...(Object.keys(rest).length > 0 ? { details: rest } : {}),
        timestamp,
        path,
      };

      response.status(statusCode).json(body);
      return;
    }

    this.logger.error(
      'Unhandled exception',
      exception instanceof Error ? exception.stack : String(exception),
    );

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'An unexpected error occurred',
      timestamp,
      path,
    } satisfies ErrorResponseBody);
  }
}
