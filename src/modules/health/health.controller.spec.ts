import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import {
  HealthController,
  type RedisPingClient,
} from './health.controller.js';

describe('HealthController', () => {
  it('returns status ok when PostgreSQL and Redis are up', async () => {
    const dataSource = {
      query: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as DataSource;
    const redis: RedisPingClient = {
      ping: vi.fn().mockResolvedValue('PONG'),
    };

    const controller = new HealthController(dataSource, redis);
    const result = await controller.check();

    expect(result.status).toBe('ok');
    expect(result.checks).toEqual({ postgres: 'up', redis: 'up' });
    expect(result.timestamp).toBeTypeOf('string');
  });

  it('throws ServiceUnavailableException (503) when PostgreSQL is down', async () => {
    const dataSource = {
      query: vi.fn().mockRejectedValue(new Error('connection refused')),
    } as unknown as DataSource;
    const redis: RedisPingClient = {
      ping: vi.fn().mockResolvedValue('PONG'),
    };

    const controller = new HealthController(dataSource, redis);

    await expect(controller.check()).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('throws ServiceUnavailableException (503) when Redis is down', async () => {
    const dataSource = {
      query: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as DataSource;
    const redis: RedisPingClient = {
      ping: vi.fn().mockRejectedValue(new Error('redis timeout')),
    };

    const controller = new HealthController(dataSource, redis);

    await expect(controller.check()).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
