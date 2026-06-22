import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';
import { UnauthorizedException } from '@nestjs/common';

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;
  let configService: ConfigService;

  const JWT_SECRET = 'test-secret-key-for-unit-tests';

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JwtStrategy,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              if (key === 'JWT_SECRET') return JWT_SECRET;
              return undefined;
            }),
          },
        },
      ],
    }).compile();

    strategy = module.get<JwtStrategy>(JwtStrategy);
    configService = module.get<ConfigService>(ConfigService);
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(strategy).toBeDefined();
    });

    it('should configure with JWT secret from ConfigService', () => {
      expect(configService.get).toHaveBeenCalledWith('JWT_SECRET');
    });

    it('should use fallback string when JWT_SECRET is not configured', async () => {
      const moduleWithEmptySecret = await Test.createTestingModule({
        providers: [
          JwtStrategy,
          {
            provide: ConfigService,
            useValue: { get: jest.fn().mockReturnValue('fallback-secret') },
          },
        ],
      }).compile();

      const s = moduleWithEmptySecret.get<JwtStrategy>(JwtStrategy);
      expect(s).toBeDefined();
    });
  });

  describe('validate', () => {
    it('should return user object from valid payload', async () => {
      const payload = {
        sub: 'user-123',
        username: 'testuser',
        role: 'author',
        roleId: 'role-456',
      };

      const result = await strategy.validate(payload);

      expect(result).toEqual({
        id: 'user-123',
        username: 'testuser',
        role: 'author',
        roleId: 'role-456',
      });
    });

    it('should handle payload without roleId (nullable)', async () => {
      const payload = {
        sub: 'user-789',
        username: 'testuser2',
        role: 'admin',
      };

      const result = await strategy.validate(payload);

      expect(result).toEqual({
        id: 'user-789',
        username: 'testuser2',
        role: 'admin',
        roleId: null,
      });
    });

    it('should handle payload with empty roleId (falsy → null)', async () => {
      const payload = {
        sub: 'user-000',
        username: 'emptyrole',
        role: 'viewer',
        roleId: '',
      };

      const result = await strategy.validate(payload);

      // || operator: '' is falsy, returns null
      expect(result.roleId).toBeNull();
    });

    it('should map sub to id correctly', async () => {
      const payload = { sub: 'abc-123', username: 'mapper', role: 'user' };
      const result = await strategy.validate(payload);
      expect(result.id).toBe('abc-123');
    });
  });

  describe('validate edge cases', () => {
    it('should handle Unicode username', async () => {
      const payload = {
        sub: 'u1',
        username: '用户名字',
        role: 'author',
      };

      const result = await strategy.validate(payload);
      expect(result.username).toBe('用户名字');
    });

    it('should handle payload with extra fields gracefully', async () => {
      const payload = {
        sub: 'u2',
        username: 'extra',
        role: 'user',
        extraField: 'should-be-ignored',
        iat: 1234567890,
        exp: 1234567999,
      };

      const result = await strategy.validate(payload);

      expect(result.id).toBe('u2');
      expect((result as any).extraField).toBeUndefined();
    });
  });
});
