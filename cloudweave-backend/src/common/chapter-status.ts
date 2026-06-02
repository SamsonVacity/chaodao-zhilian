/** 章节状态 — 显式状态机，禁止跳过中间状态 */
export enum ChapterStatus {
  DRAFT = 'draft',
  AI_GENERATED = 'ai_generated',
  REVISED = 'revised',
  POLISHED = 'polished',
}

/** 合法状态流转 */
const ALLOWED_TRANSITIONS: Record<ChapterStatus, ChapterStatus[]> = {
  [ChapterStatus.DRAFT]: [ChapterStatus.AI_GENERATED],
  [ChapterStatus.AI_GENERATED]: [ChapterStatus.REVISED],
  [ChapterStatus.REVISED]: [ChapterStatus.POLISHED],
  [ChapterStatus.POLISHED]: [],
};

/** 检查是否可以流转到目标状态 */
export function canTransition(from: ChapterStatus, to: ChapterStatus): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

/** 所有章节状态的有序列表 */
export const CHAPTER_STATUS_ORDER: ChapterStatus[] = [
  ChapterStatus.DRAFT,
  ChapterStatus.AI_GENERATED,
  ChapterStatus.REVISED,
  ChapterStatus.POLISHED,
];

/** 向下一阶段推进 */
export function nextStatus(current: ChapterStatus): ChapterStatus | null {
  const idx = CHAPTER_STATUS_ORDER.indexOf(current);
  return idx >= 0 && idx < CHAPTER_STATUS_ORDER.length - 1
    ? CHAPTER_STATUS_ORDER[idx + 1]
    : null;
}
