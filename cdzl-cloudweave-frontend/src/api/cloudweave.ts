import axios from 'axios';

const api = axios.create({
  baseURL: '/cloudweave-api/api/v1',
  timeout: 180000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('token');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

export const cloudweaveApi = {
  // 项目
  getProject: (id: string) => api.get(`/projects/${id}`).then(r => r.data),
  getProjects: () => api.get('/projects').then(r => r.data),
  createProject: (data: any) => api.post('/projects', data).then(r => r.data),

  // 大纲
  getOutline: (projectId: string) => api.get(`/projects/${projectId}/outline`).then(r => r.data),

  // 章节
  getChapters: (projectId: string) => api.get(`/projects/${projectId}/chapters`).then(r => r.data),
  getChapter: (projectId: string, chapterId: string) =>
    api.get(`/projects/${projectId}/chapters/${chapterId}`).then(r => r.data),
  updateChapter: (projectId: string, chapterId: string, data: any) =>
    api.put(`/projects/${projectId}/chapters/${chapterId}`, data).then(r => r.data),
  regenerateChapter: (projectId: string, chapterId: string) =>
    api.post(`/projects/${projectId}/chapters/${chapterId}/regenerate`).then(r => r.data),

  // 角色
  getCharacters: (projectId: string) => api.get(`/projects/${projectId}/characters`).then(r => r.data),

  // AI
  aiChat: (projectId: string, prompt: string, context?: any) =>
    api.post(`/projects/${projectId}/ai/chat`, { prompt, context }).then(r => r.data),
  aiAnalyze: (projectId: string) =>
    api.post(`/projects/${projectId}/analyze`).then(r => r.data),

  // 快速启动
  quickStart: (idea: string) =>
    api.post('/projects/quick-start', { idea }).then(r => r.data),

  // 流水线
  startPipeline: (projectId: string, startFrom?: string) =>
    api.post(`/pipeline/start`, { projectId, startFrom }).then(r => r.data),
  cancelPipeline: (projectId: string) =>
    api.post(`/pipeline/cancel`, { projectId }).then(r => r.data),

  // 导出
  exportProject: (projectId: string, format: string) =>
    api.get(`/projects/${projectId}/export/${format}`, { responseType: 'blob' }),

  // 写作统计
  getStats: (projectId: string) => api.get(`/projects/${projectId}/stats`).then(r => r.data),
};
