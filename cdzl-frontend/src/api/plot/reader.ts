/**
 * 墨枢 PlotPilot — 读者模拟 API
 * 模拟三种读者人设（硬核/休闲/挑剔）对章节进行评分反馈
 */
import request from '../request'

// 后端 reader controller: @Controller('novels')，全局前缀 api/v1/plot
// 实际路径: /api/v1/plot/novels/:novelId/reader-feedback
const BASE = '/plot/novels'

export const plotReaderFeedbackApi = {
  /** 触发读者模拟，返回三种人设的评分 */
  simulate: (novelId: string, data: { chapterId: string; content?: string; personas?: string[] }) =>
    request.post(`${BASE}/${novelId}/reader-feedback`, data),

  /** 获取某章所有读者反馈记录 */
  list: (novelId: string, chapterId?: string) =>
    request.get(`${BASE}/${novelId}/reader-feedback`, { chapterId }),

  /** 获取单条反馈详情 */
  get: (novelId: string, feedbackId: string) =>
    request.get(`${BASE}/${novelId}/reader-feedback/${feedbackId}`),
}
