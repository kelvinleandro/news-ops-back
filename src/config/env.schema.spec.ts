import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.schema.js';

const validBaseEnv = {
  DATABASE_URL: 'postgresql://newsops:newsops@localhost:5432/newsops',
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRET: 'super-secret-jwt-key-for-testing',
  OPENAI_API_KEY: 'sk-test-key',
};

describe('validateEnv', () => {
  it('applies defaults and coerces types for valid minimal input', () => {
    const parsed = validateEnv(validBaseEnv);

    expect(parsed.NODE_ENV).toBe('development');
    expect(parsed.PORT).toBe(3000);
    expect(parsed.CORS_ORIGINS).toEqual([
      'http://localhost:5173',
      'http://localhost:3001',
    ]);
    expect(parsed.MCP_NEWS_ENABLED).toBe(false);
    expect(parsed.MCP_NEWS_TRANSPORT).toBe('stdio');
    expect(parsed.OPENAI_MODEL_FAST).toBe('gpt-4o-mini');
    expect(parsed.LANGFUSE_ENABLED).toBe(false);
    expect(parsed.LANGFUSE_BASE_URL).toBe('https://cloud.langfuse.com');
  });

  it('coerces PORT, CORS_ORIGINS, MCP_NEWS_ENABLED, and LANGFUSE_*', () => {
    const parsed = validateEnv({
      ...validBaseEnv,
      PORT: '4000',
      CORS_ORIGINS: 'http://localhost:3001, https://app.local ',
      MCP_NEWS_ENABLED: 'true',
      MCP_NEWS_TRANSPORT: 'http',
      LANGFUSE_ENABLED: 'true',
      LANGFUSE_PUBLIC_KEY: 'pk-lf-test',
      LANGFUSE_SECRET_KEY: 'sk-lf-test',
      LANGFUSE_BASE_URL: 'https://us.cloud.langfuse.com',
    });

    expect(parsed.PORT).toBe(4000);
    expect(parsed.CORS_ORIGINS).toEqual([
      'http://localhost:3001',
      'https://app.local',
    ]);
    expect(parsed.MCP_NEWS_ENABLED).toBe(true);
    expect(parsed.MCP_NEWS_TRANSPORT).toBe('http');
    expect(parsed.LANGFUSE_ENABLED).toBe(true);
    expect(parsed.LANGFUSE_PUBLIC_KEY).toBe('pk-lf-test');
    expect(parsed.LANGFUSE_SECRET_KEY).toBe('sk-lf-test');
    expect(parsed.LANGFUSE_BASE_URL).toBe('https://us.cloud.langfuse.com');
  });

  it('throws a descriptive error when required variables are missing or invalid', () => {
    expect(() =>
      validateEnv({
        ...validBaseEnv,
        DATABASE_URL: '',
        JWT_SECRET: 'short',
      }),
    ).toThrow(/Invalid environment configuration/);
  });
});
