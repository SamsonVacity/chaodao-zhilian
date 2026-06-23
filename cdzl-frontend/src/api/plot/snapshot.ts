/**
 * 墨枢 PlotPilot — 统一快照 API
 * 小说全状态快照的创建、查看、回滚
 */
import request from '../request'

// 后端 snapshot controller: @Controller('novels')，全局前缀 api/v1/plot
// 实际路径: /api/v1/plot/novels/:novelId/snapshots
const BASE = '/plot/novels'

export const plotSnapshotsApi = {
  /** 获取某小说的所有快照列表 */
  list: (novelId: string) =>
    request.get(`${BASE}/${novelId}/snapshots`),

  /** 获取单个快照详情 */
  get: (novelId: string, snapshotId: string) =>
    request.get(`${BASE}/${novelId}/snapshots/${snapshotId}`),

  /** 创建快照 */
  create: (novelId: string, data?: { label?: string; description?: string }) =>
    request.post(`${BASE}/${novelId}/snapshots`, data || {}),

  /** 回滚到指定快照 */
  rollback: (novelId: string, snapshotId: string) =>
    request.post(`${BASE}/${novelId}/snapshots/${snapshotId}/rollback`),

  /** 删除快照 */
  delete: (novelId: string, snapshotId: string) =>
    request.delete(`${BASE}/${novelId}/snapshots/${snapshotId}`),

  /** 对比两个快照 */
  diff: (novelId: string, snapshotIdA: string, snapshotIdB: string) =>
    request.get(`${BASE}/${novelId}/snapshots/diff/${snapshotIdA}/${snapshotIdB}`),
}
