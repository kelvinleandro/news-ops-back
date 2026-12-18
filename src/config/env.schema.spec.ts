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
  });

  it('coerces PORT, CORS_ORIGINS, and MCP_NEWS_ENABLED', () => {
    const parsed = validateEnv({
      ...validBaseEnv,
      PORT: '4000',
      CORS_ORIGINS: 'http://localhost:3001, https://app.local ',
      MCP_NEWS_ENABLED: 'true',
      MCP_NEWS_TRANSPORT: 'http',
    });

    expect(parsed.PORT).toBe(4000);
    expect(parsed.CORS_ORIGINS).toEqual([
      'http://localhost:3001',
      'https://app.local',
    ]);
    expect(parsed.MCP_NEWS_ENABLED).toBe(true);
    expect(parsed.MCP_NEWS_TRANSPORT).toBe('http');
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
