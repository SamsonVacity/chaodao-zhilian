import request from '@/api/request';

export const statsApi = {
  getOverview: (novelId: string) => request.get(`/api/v1/plot/novels/${novelId}/stats/overview`),
  getProgress: (novelId: string) => request.get(`/api/v1/plot/novels/${novelId}/stats/progress`),
  getQualityTrend: (novelId: string) => request.get(`/api/v1/plot/novels/${novelId}/stats/quality-trend`),
  getCharacterUsage: (novelId: string) => request.get(`/api/v1/plot/novels/${novelId}/stats/character-usage`),
  getStorylineProgress: (novelId: string) => request.get(`/api/v1/plot/novels/${novelId}/stats/storyline-progress`),
  getVelocity: (novelId: string) => request.get(`/api/v1/plot/novels/${novelId}/stats/velocity`),
};
