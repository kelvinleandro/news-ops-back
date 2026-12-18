import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';
import {
  type AuthUser,
  CurrentUser,
  Public,
} from './auth.decorators.js';
import { AuthService, type LoginResponse } from './auth.service.js';

const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

type LoginInput = z.infer<typeof loginSchema>;

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with seed user email and password' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'password'],
      properties: {
        email: { type: 'string', example: 'editor@newsops.local' },
        password: { type: 'string', example: 'Editor123!' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'JWT access token and user info' })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  async login(
    @Body({ schema: loginSchema }) body: LoginInput,
  ): Promise<LoginResponse> {
    return this.authService.login(body.email, body.password);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the currently authenticated user' })
  @ApiResponse({ status: 200, description: 'Authenticated user profile' })
  @ApiResponse({ status: 401, description: 'Missing or invalid token' })
  me(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }
}
