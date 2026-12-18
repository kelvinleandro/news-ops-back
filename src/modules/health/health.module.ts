import { Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { EnvConfig } from '../../config/env.schema.js';
import {
  HealthController,
  REDIS_HEALTH_CLIENT,
} from './health.controller.js';

@Module({
  controllers: [HealthController],
  providers: [
    {
      provide: REDIS_HEALTH_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvConfig, true>) =>
        new Redis(config.get('REDIS_URL', { infer: true }), {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          connectTimeout: 2000,
          enableOfflineQueue: false,
        }),
    },
  ],
})
export class HealthModule implements OnModuleDestroy {
  constructor(@Inject(REDIS_HEALTH_CLIENT) private readonly redis: Redis) {}

  async onModuleDestroy(): Promise<void> {
    if (this.redis.status !== 'end') {
      this.redis.disconnect();
    }
  }
}
