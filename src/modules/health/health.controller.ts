import {
  Controller,
  Get,
  Inject,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { Public } from '../auth/auth.decorators.js';

export const REDIS_HEALTH_CLIENT = Symbol('REDIS_HEALTH_CLIENT');

export interface RedisPingClient {
  ping(): Promise<string>;
}

export interface HealthResponse {
  status: 'ok' | 'error';
  checks: {
    postgres: 'up' | 'down';
    redis: 'up' | 'down';
  };
  timestamp: string;
}

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(REDIS_HEALTH_CLIENT) private readonly redis: RedisPingClient,
  ) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'Check API, PostgreSQL, and Redis connectivity' })
  @ApiResponse({ status: 200, description: 'All dependencies are healthy' })
  @ApiResponse({
    status: 503,
    description: 'One or more dependencies are unavailable',
  })
  async check(): Promise<HealthResponse> {
    const [postgres, redis] = await Promise.all([
      this.checkPostgres(),
      this.checkRedis(),
    ]);

    const body: HealthResponse = {
      status: postgres === 'up' && redis === 'up' ? 'ok' : 'error',
      checks: { postgres, redis },
      timestamp: new Date().toISOString(),
    };

    if (body.status === 'error') {
      throw new ServiceUnavailableException(body);
    }

    return body;
  }

  private async checkPostgres(): Promise<'up' | 'down'> {
    try {
      await this.dataSource.query('SELECT 1');
      return 'up';
    } catch {
      return 'down';
    }
  }

  private async checkRedis(): Promise<'up' | 'down'> {
    try {
      const reply = await this.redis.ping();
      return reply === 'PONG' ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }
}
