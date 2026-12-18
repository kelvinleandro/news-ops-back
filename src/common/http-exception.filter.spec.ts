import {
  type ArgumentsHost,
  BadRequestException,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { HttpExceptionFilter } from './http-exception.filter.js';

function createMockHost(url = '/test') {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({ url }),
    }),
  } as unknown as ArgumentsHost;

  return { host, status, json };
}

describe('HttpExceptionFilter', () => {
  it('formats standard HttpException responses', () => {
    const filter = new HttpExceptionFilter();
    const { host, status, json } = createMockHost('/verifications');

    filter.catch(new BadRequestException('Invalid payload'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Invalid payload',
        path: '/verifications',
        timestamp: expect.any(String),
      }),
    );
  });

  it('preserves structured extra fields inside details for custom HttpException payloads', () => {
    const filter = new HttpExceptionFilter();
    const { host, status, json } = createMockHost('/health');

    filter.catch(
      new ServiceUnavailableException({
        status: 'error',
        checks: { postgres: 'up', redis: 'down' },
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 503,
        details: {
          status: 'error',
          checks: { postgres: 'up', redis: 'down' },
        },
      }),
    );
  });

  it('returns a generic 500 response for unexpected errors without leaking details', () => {
    const filter = new HttpExceptionFilter();
    const { host, status, json } = createMockHost('/verifications/123');

    filter.catch(new Error('sensitive db error'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 500,
        error: 'Internal Server Error',
        message: 'An unexpected error occurred',
        path: '/verifications/123',
      }),
    );
  });
});
