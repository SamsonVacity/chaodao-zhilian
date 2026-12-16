/** 导演风格选项（用于项目 brief.director_style 与导演定调阶段） */
export interface DirectorStyleOption {
  value: string
  label: string
  hint: string
}

export const DIRECTOR_STYLES: DirectorStyleOption[] = [
  { value: '', label: '按题材自动选择', hint: '由导演定调阶段从题材/画幅推断主辅风格' },
  { value: '斯皮尔伯格', label: '斯皮尔伯格', hint: '情绪牵引：先拍看见的人，再拍奇观' },
  { value: '希区柯克', label: '希区柯克', hint: '把秘密先交给观众，等待本身就是段落' },
  { value: '库布里克', label: '库布里克', hint: '单点透视、几何秩序、冷峻疏离' },
  { value: '黑泽明', label: '黑泽明', hint: '天气、群像、动作几何与节奏' },
  { value: '斯科塞斯', label: '斯科塞斯', hint: '声音先行、旁白外化、运动镜头' },
  { value: '费里尼', label: '费里尼', hint: '梦境、马戏团式群像、记忆' },
  { value: '伯格曼', label: '伯格曼', hint: '面容特写、沉默与哲学质问' },
  { value: '塔可夫斯基', label: '塔可夫斯基', hint: '时间在长镜里堆积、自然元素' },
  { value: '王家卫', label: '王家卫', hint: '霓虹、慢门、旁白碎片、都市孤独' },
  { value: '诺兰', label: '诺兰', hint: '先给规则，多时间线向同一倒计时收拢' },
  { value: '维伦纽瓦', label: '维伦纽瓦', hint: '巨物、负空间、沉默与氛围光' },
  { value: '芬奇', label: '芬奇', hint: '精准机位、冷调、高密度对白' },
  { value: '雷弗恩', label: '雷弗恩', hint: '强低频音墙、霓虹、风格化暴力' },
  { value: '毕赣', label: '毕赣', hint: '长镜、梦境、诗性旁白、地域记忆' },
  { value: '张艺谋', label: '张艺谋', hint: '色彩块、仪式感、大场面' },
  { value: '侯孝贤', label: '侯孝贤', hint: '固定远景、生活流、留白' },
  { value: '朴赞郁', label: '朴赞郁', hint: '对称、窥视、黑色幽默与复仇' },
  { value: '马力克', label: '马力克', hint: '自然光、诗意旁白、广角自然纪事' },
  { value: '迈克尔·曼', label: '迈克尔·曼', hint: '城市夜景、数字质感、职业人' },
  { value: '科恩兄弟', label: '科恩兄弟', hint: '黑色幽默、命运结构与语言笑点' },
]

export const directorLabel = (value?: string) => {
  if (!value) return '未指定'
  return value
}
