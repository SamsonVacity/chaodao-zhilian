import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

describe('AuthService refresh-token rotation', () => {
  let usersService: { findById: jest.Mock };
  let jwtService: { verify: jest.Mock; decode: jest.Mock; sign: jest.Mock };
  let blacklist: {
    isFamilyRevoked: jest.Mock;
    isBlacklisted: jest.Mock;
    wasRecentlyBlacklisted: jest.Mock;
    add: jest.Mock;
    revokeFamilyForToken: jest.Mock;
  };
  let service: AuthService;

  beforeEach(() => {
    usersService = { findById: jest.fn().mockResolvedValue({ id: 'user-1', username: 'sam', isActive: true }) };
    jwtService = {
      verify: jest.fn(),
      decode: jest.fn().mockReturnValue({ exp: 4102444800 }),
      sign: jest.fn((_payload, options) => options?.expiresIn === '30d' ? 'new-refresh' : 'new-access'),
    };
    blacklist = {
      isFamilyRevoked: jest.fn().mockReturnValue(false),
      isBlacklisted: jest.fn().mockReturnValue(false),
      wasRecentlyBlacklisted: jest.fn().mockReturnValue(false),
      add: jest.fn(),
      revokeFamilyForToken: jest.fn(),
    };
    service = new AuthService(
      usersService as any,
      jwtService as any,
      {} as any,
      {} as any,
      blacklist as any,
      {} as any,
      {} as any,
      {
        start: jest.fn(), failure: jest.fn(), end: jest.fn(),
        state: jest.fn().mockResolvedValue('active'), renew: jest.fn().mockResolvedValue(true),
      } as any,
    );
  });

  it('rotates a refresh token once and preserves its session family', async () => {
    jwtService.verify.mockReturnValue({ sub: 'user-1', tokenUse: 'refresh', sid: 'family-1' });

    const result = await service.refreshToken('old-refresh');

    expect(blacklist.add).toHaveBeenCalledWith('old-refresh', 'family-1');
    expect(result.accessToken).toBe('new-access');
    expect(result.refreshToken).toBe('new-refresh');
    expect(jwtService.sign).toHaveBeenCalledWith(
      expect.objectContaining({ tokenUse: 'refresh', sid: 'family-1' }),
      { expiresIn: '30d' },
    );
  });

  it('rejects refresh tokens presented as access tokens', async () => {
    jwtService.verify.mockReturnValue({ sub: 'user-1', tokenUse: 'access' });

    await expect(service.refreshToken('access-token')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(usersService.findById).not.toHaveBeenCalled();
  });

  it('rejects recent duplicate requests without revoking the family', async () => {
    jwtService.verify.mockReturnValue({ sub: 'user-1', tokenUse: 'refresh', sid: 'family-1' });
    blacklist.isBlacklisted.mockReturnValue(true);
    blacklist.wasRecentlyBlacklisted.mockReturnValue(true);

    await expect(service.refreshToken('old-refresh')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(blacklist.revokeFamilyForToken).not.toHaveBeenCalled();
    expect(usersService.findById).not.toHaveBeenCalled();
  });

  it('revokes the family when an old refresh token is replayed', async () => {
    jwtService.verify.mockReturnValue({ sub: 'user-1', tokenUse: 'refresh', sid: 'family-1' });
    blacklist.isBlacklisted.mockReturnValue(true);
    blacklist.wasRecentlyBlacklisted.mockReturnValue(false);

    await expect(service.refreshToken('old-refresh')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(blacklist.revokeFamilyForToken).toHaveBeenCalledWith('old-refresh', 'family-1');
  });
});
