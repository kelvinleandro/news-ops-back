import {
  type ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Reflector } from '@nestjs/core';
import type { Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { EnvConfig } from '../../config/env.schema.js';
import { RolesGuard } from './auth.guards.js';
import { AuthService } from './auth.service.js';
import type { User } from './entities/user.entity.js';
import { hashPassword } from './password.util.js';

function createConfigMock(): ConfigService<EnvConfig, true> {
  const values: Record<string, string> = {
    JWT_SECRET: 'test-jwt-secret-that-is-at-least-32-chars-long',
    JWT_EXPIRES_IN: '1h',
  };

  return {
    get: vi.fn((key: string) => values[key]),
  } as unknown as ConfigService<EnvConfig, true>;
}

describe('AuthService', () => {
  it('returns an access token and user profile on valid login', async () => {
    const passwordHash = await hashPassword('Editor123!');
    const mockUser: User = {
      id: 'user-1',
      email: 'editor@newsops.local',
      name: 'Editor-Chefe',
      passwordHash,
      role: 'EDITOR',
      createdAt: new Date(),
    };

    const repo = {
      findOne: vi.fn().mockResolvedValue(mockUser),
    } as unknown as Repository<User>;

    const service = new AuthService(repo, createConfigMock());
    const result = await service.login('Editor@NewsOps.local', 'Editor123!');

    expect(result.accessToken).toBeTypeOf('string');
    expect(result.user).toEqual({
      id: 'user-1',
      email: 'editor@newsops.local',
      name: 'Editor-Chefe',
      role: 'EDITOR',
    });

    const verified = await service.verifyTokenAndLoadUser(result.accessToken);
    expect(verified).toEqual(result.user);
  });

  it('throws UnauthorizedException on wrong password or unknown email', async () => {
    const repo = {
      findOne: vi.fn().mockResolvedValue(null),
    } as unknown as Repository<User>;

    const service = new AuthService(repo, createConfigMock());

    await expect(
      service.login('unknown@newsops.local', 'any'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects malformed or tampered tokens', async () => {
    const repo = {
      findOne: vi.fn(),
    } as unknown as Repository<User>;

    const service = new AuthService(repo, createConfigMock());

    await expect(
      service.verifyTokenAndLoadUser('not.a.valid.jwt'),
    ).rejects.toThrow(UnauthorizedException);
  });
});

describe('RolesGuard', () => {
  function createContext(role?: 'REPORTER' | 'EDITOR'): ExecutionContext {
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: role
            ? {
                id: 'u1',
                email: 'a@b.local',
                name: 'Test',
                role,
              }
            : undefined,
        }),
      }),
    } as unknown as ExecutionContext;
  }

  it('allows access when user role matches @Roles', () => {
    const reflector = {
      getAllAndOverride: vi
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(['EDITOR']),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(createContext('EDITOR'))).toBe(true);
  });

  it('throws ForbiddenException when REPORTER accesses EDITOR-only route', () => {
    const reflector = {
      getAllAndOverride: vi
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(['EDITOR']),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);
    expect(() => guard.canActivate(createContext('REPORTER'))).toThrow(
      ForbiddenException,
    );
  });
});
