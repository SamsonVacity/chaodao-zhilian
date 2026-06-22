import request from '@/api/request';

const BASE = (novelId: string) => `/plot/novels/${novelId}`;

export const autopilotApi = {
  start: (novelId: string, chapterCount: number) => request.post(`/engine/runtime/start`, { novel_id: novelId, chapter_count: chapterCount }),
  pause: (novelId: string) => request.post(`/engine/runtime/pause`, { novel_id: novelId }),
  resume: (novelId: string) => request.post(`/engine/runtime/resume`, { novel_id: novelId }),
  stop: (novelId: string) => request.post(`/engine/runtime/stop`, { novel_id: novelId }),
  getStatus: (novelId: string) => request.get(`/engine/runtime/status/${novelId}`),
  writeChapter: (novelId: string, chapter: number) => request.post(`/engine/runtime/write-chapter`, { novel_id: novelId, chapter_number: chapter }),
  planAct: (novelId: string, data: any) => request.post(`/engine/runtime/plan-act`, { novel_id: novelId, ...data }),
  planNext: (novelId: string, chapter: number) => request.post(`/engine/runtime/plan-next`, { novel_id: novelId, chapter_number: chapter }),
  getLifecycle: (novelId: string) => request.get(`/engine/runtime/lifecycle/${novelId}`),
};
