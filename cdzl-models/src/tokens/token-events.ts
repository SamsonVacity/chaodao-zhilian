/**
 * 令牌生命周期事件
 *
 * 用事件而不是直接依赖 GrantsService，是为了避免
 * TokensModule ←→ GrantsModule 的循环依赖。
 */
export const TOKEN_REVOKED_EVENT = 'token.revoked';

export interface TokenRevokedPayload {
  tokenId: number;
  tokenName: string;
  /** 是否同时删除令牌本身（true=删除，false=禁用） */
  deleted: boolean;
}
