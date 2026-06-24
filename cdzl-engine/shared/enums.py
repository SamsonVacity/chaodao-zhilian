"""
共享枚举 — 引擎全局常量与配置
"""

from enum import Enum


# ============================================================================
# LLM 引擎配置
# ============================================================================

LLM_ENGINE_URL = "http://127.0.0.1:18006/api/v1/engine/llm/generate"
GUARDRAIL_CHECK_URL = "http://127.0.0.1:18006/api/v1/engine/guardrail/check"
BACKEND_BASE_URL = "http://127.0.0.1:18002/api/v1/plot"

# ============================================================================
# 熔断器阈值
# ============================================================================

MAX_CONSECUTIVE_ERRORS = 3
MAX_QUALITY_DROPS = 3
MIN_QUALITY_SCORE = 40

# ============================================================================
# 质量护栏权重（对标 GovernanceEngineService）
# ============================================================================

GUARDRAIL_WEIGHTS = {
    "language_style": 0.23,
    "character_consistency": 0.23,
    "plot_density": 0.18,
    "rhythm": 0.13,
    "viewpoint": 0.10,
    "macro_pacing": 0.08,
    "naming": 0.05,
}

# ============================================================================
# 管线步骤名称
# ============================================================================

PIPELINE_STEPS = [
    "load_state",
    "compile_context",
    "build_beat_contract",
    "generate_prompt",
    "invoke_llm",
    "prose_compose",
    "apply_foreshadows",
    "quality_guardrails",
    "save_checkpoint",
    "update_evolution",
]

# ============================================================================
# 章后管线步骤
# ============================================================================

POST_CHAPTER_STEPS = [
    "narrativeSync",
    "saveSummary",
    "saveTriples",
    "processForeshadows",
    "updateStorylines",
    "updateCharacters",
    "saveCausalEdges",
    "bridgeContext",
]

# ============================================================================
# 故事阶段预算
# ============================================================================

PHASE_BUDGETS = {
    "opening": {
        "word_budget": 3000,
        "max_new_storylines": 3,
        "max_reveals": 1,
        "tension_target": 30,
    },
    "development": {
        "word_budget": 4000,
        "max_new_storylines": 2,
        "max_reveals": 3,
        "tension_target": 50,
    },
    "convergence": {
        "word_budget": 4500,
        "max_new_storylines": 1,
        "max_reveals": 4,
        "tension_target": 70,
    },
    "finale": {
        "word_budget": 5000,
        "max_new_storylines": 0,
        "max_reveals": 5,
        "tension_target": 90,
    },
}

# ============================================================================
# 叙事同步 System Prompt
# ============================================================================

NARRATIVE_SYNC_PROMPT = """你是一位专业的小说分析师。给定一个章节，请完成以下分析并返回 JSON。

只返回有效的 JSON，不要 markdown，不要解释。JSON 必须符合以下模式：

{
  "summary": "章节的简洁摘要（中文 2-4 句）",
  "events": [
    { "subject": "主体", "predicate": "动作", "object": "客体" }
  ],
  "foreshadows": [
    {
      "title": "伏笔名称",
      "description": "伏笔描述",
      "severity": "minor|moderate|major|critical",
      "status": "planted|revealed",
      "relatedForeshadowId": null
    }
  ],
  "storylineUpdates": [
    {
      "storylineName": "故事线名称",
      "progress": 10,
      "note": "本故事线在本章的进展说明"
    }
  ],
  "tensionScore": 65,
  "characterUpdates": [
    {
      "characterName": "角色名",
      "stateChange": "角色在本章的状态变化描述"
    }
  ],
  "causalEdges": [
    {
      "sourceEvent": "前因事件描述",
      "targetEvent": "后果事件描述",
      "relation": "因果关系的类型（触发/加强/反转/消解）"
    }
  ]
}"""

# ============================================================================
# 演化引擎 System Prompt
# ============================================================================

EVOLUTION_SYSTEM_PROMPT = """你是一位小说角色状态分析师。分析新章节对角色状态和关系的影响。

只返回 JSON：
{
  "characterChanges": [
    { "characterName": "角色名", "stateChange": "状态变化描述", "changeType": "growth|regression|revelation|relationship|none" }
  ],
  "relationshipChanges": [
    { "character1": "角色1", "character2": "角色2", "changeDescription": "关系变化描述" }
  ],
  "worldSettingChanges": [
    { "settingName": "设定名称", "changeDescription": "变化描述" }
  ],
  "timelineAdvance": {
    "timeJump": "时间推进描述",
    "significant": true
  }
}"""

# ============================================================================
# 章节评审 System Prompt
# ============================================================================

CHAPTER_REVIEW_PROMPT = """你是一位资深小说编辑。请评审以下章节，给出评分和改进建议：

请严格返回 JSON 格式：
{
  "score": <0-100 整数>,
  "passed": <true/false>,
  "issues": ["问题1", "问题2"],
  "suggestions": ["建议1", "建议2"],
  "action": "accept" 或 "regenerate"
}

评分标准：
- 90-100: 优秀，可直接发布
- 75-89: 良好，小幅修改
- 60-74: 合格，建议修订
- 0-59: 不合格，需重写"""
