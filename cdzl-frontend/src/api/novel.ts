import request from './request'

export interface GenerationPrefsDTO { [key: string]: unknown }
export const novelApi = {
  getNovel: (slug: string) => request.get(`/novels/${encodeURIComponent(slug)}`),
  updateNovel: (slug: string, data: { generation_prefs: GenerationPrefsDTO }) => request.patch(`/novels/${encodeURIComponent(slug)}`, data),
}
