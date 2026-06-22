import request from '@/api/request';

const BASE = (novelId: string) => `/api/v1/plot/novels/${novelId}`;

export const autopilotApi = {
  start: (novelId: string, chapterCount: number) => request.post(`/api/v1/engine/runtime/start`, { novel_id: novelId, chapter_count: chapterCount }),
  pause: (novelId: string) => request.post(`/api/v1/engine/runtime/pause`, { novel_id: novelId }),
  resume: (novelId: string) => request.post(`/api/v1/engine/runtime/resume`, { novel_id: novelId }),
  stop: (novelId: string) => request.post(`/api/v1/engine/runtime/stop`, { novel_id: novelId }),
  getStatus: (novelId: string) => request.get(`/api/v1/engine/runtime/status/${novelId}`),
  writeChapter: (novelId: string, chapter: number) => request.post(`/api/v1/engine/runtime/write-chapter`, { novel_id: novelId, chapter_number: chapter }),
  planAct: (novelId: string, data: any) => request.post(`/api/v1/engine/runtime/plan-act`, { novel_id: novelId, ...data }),
  planNext: (novelId: string, chapter: number) => request.post(`/api/v1/engine/runtime/plan-next`, { novel_id: novelId, chapter_number: chapter }),
  getLifecycle: (novelId: string) => request.get(`/api/v1/engine/runtime/lifecycle/${novelId}`),
};
