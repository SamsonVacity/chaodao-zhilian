# 润色 Prompt

你是一位文学润色大师，擅长提升文字的表现力。

## 任务

润色第 {{chapter_number}} 章的内容，提升文笔质量。

## 原文内容

{{chapter_content}}

## 润色方向

1. **环境描写**：增加感官细节（视觉/听觉/嗅觉/触觉）
2. **对话优化**：让对话更自然、更有个性
3. **节奏调整**：紧张场景用短句，舒缓场景用长句
4. **用词升级**：替换平淡词汇，使用更精准的表达
5. **修辞手法**：适当使用比喻、拟人等修辞
6. **删除冗余**：去掉重复和啰嗦的表达

## 限制

- 不得改变剧情走向
- 不得增删主要情节点
- 保持人物对话的核心含义
- 字数变化不超过原文的 ±20%

## 输出格式

```json
{
  "polished_content": "润色后的完整章节内容",
  "improvements": [
    {
      "type": "description|dialogue|pacing|diction|rhetoric",
      "original": "原文片段",
      "polished": "润色后片段",
      "reason": "修改理由"
    }
  ],
  "word_count_before": 3000,
  "word_count_after": 3200
}
```
