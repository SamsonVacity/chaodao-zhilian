/**
 * 墨枢 PlotPilot — 检查点 & 快照 API
 */
import request from '../request'

const BASE = '/api/v1/plot/checkpoints'

export const plotCheckpointsApi = {
  list: (novelId: string) => request.get(`${BASE}?novelId=${novelId}`),
  get: (id: string) => request.get(`${BASE}/${id}`),
  create: (data: any) => request.post(BASE, data),
  autoCreate: (novelId: string, name?: string, snapshotType?: string) =>
    request.post(`${BASE}/auto`, { novelId, name, snapshotType }),
  restore: (id: string) => request.post(`${BASE}/${id}/restore`),
  delete: (id: string) => request.delete(`${BASE}/${id}`),
}

export const plotSnapshotsApi = {
  list: (checkpointId: string) => request.get(`${BASE}/${checkpointId}/snapshots`),
  get: (checkpointId: string, snapshotId: string) =>
    request.get(`${BASE}/${checkpointId}/snapshots/${snapshotId}`),
  create: (checkpointId: string, data: any) =>
    request.post(`${BASE}/${checkpointId}/snapshots`, data),
  compare: (checkpointId: string, fromId: string, toId: string) =>
    request.get(`${BASE}/${checkpointId}/compare?from=${fromId}&to=${toId}`),
}
