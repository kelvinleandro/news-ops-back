import type { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import { CallbackHandler } from '@langfuse/langchain';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import type { EnvConfig } from '../../config/env.schema.js';

export interface LangfuseTraceContext {
  verificationId: string;
  userId?: string;
}

export interface TracingRuntime {
  forceFlush(): Promise<void>;
  shutdown(): Promise<void>;
}

export interface LangfuseRuntimeFactory {
  init(params: {
    publicKey: string;
    secretKey: string;
    baseUrl: string;
  }): TracingRuntime;
  createCallbackHandler(params: {
    sessionId: string;
    userId?: string;
    tags: string[];
  }): BaseCallbackHandler;
}

const defaultRuntimeFactory: LangfuseRuntimeFactory = {
  init({ publicKey, secretKey, baseUrl }) {
    const spanProcessor = new LangfuseSpanProcessor({
      publicKey,
      secretKey,
      baseUrl,
    });
    const provider = new NodeTracerProvider({
      spanProcessors: [spanProcessor],
    });
    provider.register();

    return {
      forceFlush: () => spanProcessor.forceFlush(),
      shutdown: () => provider.shutdown(),
    };
  },
  createCallbackHandler({ sessionId, userId, tags }) {
    return new CallbackHandler({
      sessionId,
      ...(userId ? { userId } : {}),
      tags,
    });
  },
};

@Injectable()
export class LangfuseTracingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LangfuseTracingService.name);
  private runtime: TracingRuntime | null = null;
  private readonly factory: LangfuseRuntimeFactory;

  constructor(
    private readonly config: ConfigService<EnvConfig, true>,
    @Optional() factory?: LangfuseRuntimeFactory,
  ) {
    this.factory = factory ?? defaultRuntimeFactory;
  }

  onModuleInit(): void {
    const enabled = this.config.get('LANGFUSE_ENABLED', { infer: true });
    if (!enabled) {
      return;
    }

    const publicKey = this.config
      .get('LANGFUSE_PUBLIC_KEY', { infer: true })
      ?.trim();
    const secretKey = this.config
      .get('LANGFUSE_SECRET_KEY', { infer: true })
      ?.trim();
    const baseUrl = this.config.get('LANGFUSE_BASE_URL', { infer: true });

    if (!publicKey || !secretKey) {
      this.logger.warn(
        'LANGFUSE_ENABLED is true, but LANGFUSE_PUBLIC_KEY or LANGFUSE_SECRET_KEY is missing. Langfuse tracing disabled.',
      );
      return;
    }

    this.runtime = this.factory.init({ publicKey, secretKey, baseUrl });
    this.logger.log(`Langfuse OpenTelemetry tracing enabled (${baseUrl})`);
  }

  isEnabled(): boolean {
    return this.runtime !== null;
  }

  getCallbacks(context: LangfuseTraceContext): BaseCallbackHandler[] {
    if (!this.runtime) {
      return [];
    }

    return [
      this.factory.createCallbackHandler({
        sessionId: context.verificationId,
        userId: context.userId,
        tags: ['newsroom-verifier'],
      }),
    ];
  }

  async flush(): Promise<void> {
    if (!this.runtime) {
      return;
    }
    await this.runtime.forceFlush();
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.runtime) {
      return;
    }

    try {
      await this.runtime.forceFlush();
      await this.runtime.shutdown();
    } finally {
      this.runtime = null;
    }
  }
}
