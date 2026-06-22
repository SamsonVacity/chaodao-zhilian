/**
 * 墨枢 PlotPilot — 分类体系 API
 * 网文流派分类树 / 开篇模式画像
 */
import request from '../request'

const BASE = '/api/v1/plot/taxonomy'

export const plotTaxonomyApi = {
  /** 获取流派分类树 */
  getTree: () => request.get(`${BASE}/tree`),

  /** 获取流派捆绑包 */
  getBundle: (bundleId: string) => request.get(`${BASE}/bundles/${bundleId}`),

  /** 获取开篇模式列表 */
  getOpeningProfiles: () => request.get(`${BASE}/opening-profiles`),

  /** 获取开篇模式详情 */
  getOpeningProfile: (profileId: string) => request.get(`${BASE}/opening-profiles/${profileId}`),
}
