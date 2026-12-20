import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatOpenAI } from '@langchain/openai';
import type { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../../config/env.schema.js';

export const FAST_CHAT_MODEL = Symbol('FAST_CHAT_MODEL');
export const STRONG_CHAT_MODEL = Symbol('STRONG_CHAT_MODEL');

export interface AgentChatModel {
  readonly modelName: string;
  readonly model: BaseChatModel;
}

export const agentChatModelProviders: Provider[] = [
  {
    provide: FAST_CHAT_MODEL,
    inject: [ConfigService],
    useFactory: (config: ConfigService<EnvConfig, true>): AgentChatModel => {
      const modelName = config.get('OPENAI_MODEL_FAST', { infer: true });
      return {
        modelName,
        model: new ChatOpenAI({
          apiKey: config.get('OPENAI_API_KEY', { infer: true }),
          model: modelName,
          // temperature: 0,
        }),
      };
    },
  },
  {
    provide: STRONG_CHAT_MODEL,
    inject: [ConfigService],
    useFactory: (config: ConfigService<EnvConfig, true>): AgentChatModel => {
      const modelName = config.get('OPENAI_MODEL_STRONG', { infer: true });
      return {
        modelName,
        model: new ChatOpenAI({
          apiKey: config.get('OPENAI_API_KEY', { infer: true }),
          model: modelName,
          // temperature: 0,
        }),
      };
    },
  },
];
