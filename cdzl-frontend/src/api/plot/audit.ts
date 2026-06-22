import request from '@/api/request';

export const auditApi = {
  run: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/audit/run`, data),
  getReport: (novelId: string, chapter: number) => request.get(`/api/v1/plot/novels/${novelId}/audit/report/${chapter}`),
  antiAI: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/audit/anti-ai`, data),
  scanCliches: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/audit/cliches`, data),
  diagnoseConflicts: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/audit/conflicts`, data),
  getHistory: (novelId: string) => request.get(`/api/v1/plot/novels/${novelId}/audit/history`),
  getImprovement: (novelId: string, chapter: number, data?: any) => request.get(`/api/v1/plot/novels/${novelId}/audit/improvement/${chapter}`, { params: data }),
};
