import request from '@/api/request';

export const blueprintApi = {
  getStructure: (novelId: string) => request.get(`/api/v1/plot/novels/${novelId}/blueprint/structure`),
  upsertStructure: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/blueprint/structure`, data),
  planAct: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/blueprint/plan-act`, data),
  planChapter: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/blueprint/plan-chapter`, data),
  getChapterBlueprint: (novelId: string, chapter: number) => request.get(`/api/v1/plot/novels/${novelId}/blueprint/chapter/${chapter}`),
  evaluate: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/blueprint/evaluate`, data),
  adjust: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/blueprint/adjust`, data),
};
