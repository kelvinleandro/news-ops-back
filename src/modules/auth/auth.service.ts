import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { jwtVerify, SignJWT } from 'jose';
import type { Repository } from 'typeorm';
import type { EnvConfig } from '../../config/env.schema.js';
import type { AuthUser } from './auth.decorators.js';
import { User } from './entities/user.entity.js';
import { verifyPassword } from './password.util.js';

export interface LoginResponse {
  accessToken: string;
  user: AuthUser;
}

@Injectable()
export class AuthService {
  private readonly jwtSecretBytes: Uint8Array;
  private readonly jwtExpiresIn: string;

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly config: ConfigService<EnvConfig, true>,
  ) {
    this.jwtSecretBytes = new TextEncoder().encode(
      this.config.get('JWT_SECRET', { infer: true }),
    );
    this.jwtExpiresIn = this.config.get('JWT_EXPIRES_IN', { infer: true });
  }

  async login(email: string, password: string): Promise<LoginResponse> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.usersRepository.findOne({
      where: { email: normalizedEmail },
    });

    const passwordValid = await verifyPassword(password, user?.passwordHash);
    if (!user || !passwordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const accessToken = await new SignJWT({
      email: user.email,
      role: user.role,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(this.jwtExpiresIn)
      .sign(this.jwtSecretBytes);

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    };
  }

  async verifyTokenAndLoadUser(token: string): Promise<AuthUser> {
    try {
      const { payload } = await jwtVerify(token, this.jwtSecretBytes, {
        algorithms: ['HS256'],
      });

      const userId = payload.sub;
      if (!userId) {
        throw new UnauthorizedException('Invalid authentication token');
      }

      const user = await this.usersRepository.findOne({
        where: { id: userId },
      });

      if (!user) {
        throw new UnauthorizedException('User not found');
      }

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      };
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}
