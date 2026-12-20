import type { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { EnvConfig } from '../../config/env.schema.js';
import {
  type LangfuseRuntimeFactory,
  LangfuseTracingService,
} from './langfuse-tracing.service.js';

function createConfig(values: Record<string, unknown>) {
  return {
    get: vi.fn((key: string) => values[key]),
  } as unknown as ConfigService<EnvConfig, true>;
}

describe('LangfuseTracingService', () => {
  it('stays disabled and returns empty callbacks when LANGFUSE_ENABLED is false', () => {
    const init = vi.fn();
    const createCallbackHandler = vi.fn();
    const factory: LangfuseRuntimeFactory = { init, createCallbackHandler };

    const service = new LangfuseTracingService(
      createConfig({ LANGFUSE_ENABLED: false }),
      factory,
    );

    service.onModuleInit();

    expect(service.isEnabled()).toBe(false);
    expect(service.getCallbacks({ verificationId: 'ver-1' })).toEqual([]);
    expect(init).not.toHaveBeenCalled();
  });

  it('degrades safely when enabled without API keys', () => {
    const init = vi.fn();
    const factory: LangfuseRuntimeFactory = {
      init,
      createCallbackHandler: vi.fn(),
    };

    const service = new LangfuseTracingService(
      createConfig({
        LANGFUSE_ENABLED: true,
        LANGFUSE_PUBLIC_KEY: '',
        LANGFUSE_SECRET_KEY: '',
        LANGFUSE_BASE_URL: 'https://cloud.langfuse.com',
      }),
      factory,
    );

    service.onModuleInit();

    expect(service.isEnabled()).toBe(false);
    expect(service.getCallbacks({ verificationId: 'ver-1' })).toEqual([]);
    expect(init).not.toHaveBeenCalled();
  });

  it('initializes OTel runtime, creates per-run CallbackHandler, and flushes/shuts down cleanly', async () => {
    const forceFlush = vi.fn().mockResolvedValue(undefined);
    const shutdown = vi.fn().mockResolvedValue(undefined);
    const fakeHandler = { name: 'langfuse-handler' } as BaseCallbackHandler;
    const init = vi.fn().mockReturnValue({ forceFlush, shutdown });
    const createCallbackHandler = vi.fn().mockReturnValue(fakeHandler);
    const factory: LangfuseRuntimeFactory = { init, createCallbackHandler };

    const service = new LangfuseTracingService(
      createConfig({
        LANGFUSE_ENABLED: true,
        LANGFUSE_PUBLIC_KEY: 'pk-lf-123',
        LANGFUSE_SECRET_KEY: 'sk-lf-456',
        LANGFUSE_BASE_URL: 'https://cloud.langfuse.com',
      }),
      factory,
    );

    service.onModuleInit();

    expect(service.isEnabled()).toBe(true);
    expect(init).toHaveBeenCalledWith({
      publicKey: 'pk-lf-123',
      secretKey: 'sk-lf-456',
      baseUrl: 'https://cloud.langfuse.com',
    });

    const callbacks = service.getCallbacks({
      verificationId: 'ver-99',
      userId: 'user-7',
    });
    expect(callbacks).toEqual([fakeHandler]);
    expect(createCallbackHandler).toHaveBeenCalledWith({
      sessionId: 'ver-99',
      userId: 'user-7',
      tags: ['newsroom-verifier'],
    });

    await service.onModuleDestroy();
    expect(forceFlush).toHaveBeenCalledTimes(1);
    expect(shutdown).toHaveBeenCalledTimes(1);
    expect(service.isEnabled()).toBe(false);
  });
});
