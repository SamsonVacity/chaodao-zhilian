import request from '@/api/request'

/** 后端 /models/custom 的 pageSize 硬上限（service 里 Math.min(pageSize, 200)） */
export const CUSTOM_MODEL_PAGE_SIZE = 200

/**
 * 拉取全部自定义模型（模型列表）。
 *
 * 后端 /models/custom 是分页接口，pageSize 上限 200：
 * 直接传 pageSize: 500 只会拿到第一页 200 条，模型库超过 200 条时会漏模型
 * （渠道卡片「未登记」误报就是这么来的）。
 * 需要「全量」的地方统一走这里，循环翻页直到收齐（最多 50 页兜底）。
 */
export async function fetchAllCustomModels(params: Record<string, any> = {}): Promise<any[]> {
  const all: any[] = []
  for (let page = 1; page <= 50; page++) {
    const res: any = await request.get('/models/custom', {
      params: { ...params, page, pageSize: CUSTOM_MODEL_PAGE_SIZE },
    })
    const list: any[] = Array.isArray(res) ? res : (res?.data || [])
    all.push(...list)
    const total = Number(res?.total)
    if (list.length < CUSTOM_MODEL_PAGE_SIZE || (Number.isFinite(total) && all.length >= total)) break
  }
  return all
}
