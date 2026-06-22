import request from '@/api/request';

export const worldApi = {
  getSettings: (novelId: string, category?: string) => request.get(`/api/v1/plot/novels/${novelId}/world/settings`, { params: { category } }),
  upsertSetting: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/world/settings`, data),
  getKnowledgeGraph: (novelId: string) => request.get(`/api/v1/plot/novels/${novelId}/world/knowledge-graph`),
  queryGraph: (novelId: string, entityId: string) => request.get(`/api/v1/plot/novels/${novelId}/world/knowledge-graph/${entityId}`),
  addRelation: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/world/knowledge-graph/relation`, data),
  getChronicles: (novelId: string, chapter?: number) => request.get(`/api/v1/plot/novels/${novelId}/world/chronicles`, { params: { chapter } }),
  addChronicle: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/world/chronicles`, data),
  getCast: (novelId: string) => request.get(`/api/v1/plot/novels/${novelId}/world/cast`),
  upsertCast: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/world/cast`, data),
  getCastStats: (novelId: string) => request.get(`/api/v1/plot/novels/${novelId}/world/cast/stats`),
};
