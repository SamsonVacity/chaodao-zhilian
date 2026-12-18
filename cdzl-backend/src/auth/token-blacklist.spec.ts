import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

describe('TokenBlacklist', () => {
  let directory: string;
  let file: string;
  let blacklist: any;

  const tokenWithExpiry = (exp: number) =>
    `header.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.signature`;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cdzl-token-blacklist-'));
    file = path.join(directory, 'blacklist.json');
    process.env.TOKEN_BLACKLIST_FILE = file;
    jest.resetModules();
    const { TokenBlacklist } = require('./token-blacklist');
    blacklist = new TokenBlacklist();
  });

  afterEach(() => {
    blacklist?.onModuleDestroy();
    delete process.env.TOKEN_BLACKLIST_FILE;
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('persists only a hash and recognizes a revoked token', () => {
    const token = tokenWithExpiry(Math.floor(Date.now() / 1000) + 60);

    blacklist.add(token);

    const persisted = fs.readFileSync(file, 'utf8');
    expect(persisted).not.toContain(token);
    expect(blacklist.isBlacklisted(token)).toBe(true);
    expect(blacklist.isBlacklisted('another-token')).toBe(false);
  });

  it('migrates legacy plaintext entries to hashes', () => {
    const token = tokenWithExpiry(Math.floor(Date.now() / 1000) + 60);
    fs.writeFileSync(file, JSON.stringify([token]));

    blacklist.onModuleInit();

    expect(blacklist.isBlacklisted(token)).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).not.toContain(token);
    blacklist.onModuleDestroy();
  });

  it('does not retain already expired tokens', () => {
    const token = tokenWithExpiry(Math.floor(Date.now() / 1000) - 1);

    blacklist.add(token);

    expect(blacklist.isBlacklisted(token)).toBe(false);
    expect(fs.existsSync(file)).toBe(false);
  });

  it('tracks refresh-token reuse within a session family', () => {
    const familyId = 'session-family-id';
    const token = tokenWithExpiry(Math.floor(Date.now() / 1000) + 60);

    blacklist.add(token, familyId);
    expect(blacklist.wasRecentlyBlacklisted(token)).toBe(true);
    blacklist.revokeFamilyForToken(token);

    expect(blacklist.isFamilyRevoked(familyId)).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).not.toContain(familyId);
  });
});
