/**
 * 墨枢 PlotPilot — 统一快照 API
 * 小说全状态快照的创建、查看、回滚
 */
import request from '../request'

const BASE = '/api/v1/plot/snapshots'

export const plotSnapshotsApi = {
  /** 获取某小说的所有快照列表 */
  list: (novelId: string) =>
    request.get(`${BASE}/novel/${novelId}`),

  /** 获取单个快照详情 */
  get: (novelId: string, snapshotId: string) =>
    request.get(`${BASE}/novel/${novelId}/${snapshotId}`),

  /** 创建快照 */
  create: (novelId: string, data?: { label?: string; description?: string }) =>
    request.post(`${BASE}/novel/${novelId}`, data || {}),

  /** 回滚到指定快照 */
  rollback: (novelId: string, snapshotId: string) =>
    request.post(`${BASE}/novel/${novelId}/${snapshotId}/rollback`),

  /** 删除快照 */
  delete: (novelId: string, snapshotId: string) =>
    request.delete(`${BASE}/novel/${novelId}/${snapshotId}`),

  /** 对比两个快照 */
  diff: (novelId: string, snapshotIdA: string, snapshotIdB: string) =>
    request.get(`${BASE}/novel/${novelId}/diff/${snapshotIdA}/${snapshotIdB}`),
}
