"""
共享类型定义
"""

from typing import Any, Dict, List, Optional, TypedDict


class LLMGenerateRequest(TypedDict, total=False):
    """LLM 生成请求"""
    promptNodeKey: Optional[str]
    inputParams: Optional[Dict[str, Any]]
    systemPrompt: Optional[str]
    userPrompt: Optional[str]
    temperature: Optional[float]
    maxTokens: Optional[int]


class LLMGenerateResponse(TypedDict, total=False):
    """LLM 生成响应"""
    text: str
    output: str
    usage: Optional[Dict[str, int]]


class ChapterData(TypedDict, total=False):
    """章节数据（从后端获取）"""
    id: str
    novelId: str
    number: int
    title: str
    content: str
    status: str
    tensionScore: Optional[float]
    userId: Optional[str]


class NovelData(TypedDict, total=False):
    """小说数据（从后端获取）"""
    id: str
    title: str
    premise: Optional[str]
    genre: Optional[str]
    autopilotStatus: Optional[str]
    currentStage: Optional[str]
    maxAutoChapters: Optional[int]
    currentAutoChapters: Optional[int]
    consecutiveErrorCount: Optional[int]
    lastChapterTension: Optional[float]


class CharacterData(TypedDict, total=False):
    """角色数据"""
    id: str
    novelId: str
    name: str
    status: Optional[str]
    personality: Optional[str]
    role: Optional[str]
    arc: Optional[str]


class ForeshadowData(TypedDict, total=False):
    """伏笔数据"""
    id: str
    novelId: str
    title: str
    description: str
    severity: str
    status: str
    plantChapterId: Optional[str]
    plantChapterTitle: Optional[str]
    revealChapterId: Optional[str]
    revealChapterTitle: Optional[str]


class StorylineData(TypedDict, total=False):
    """故事线数据"""
    id: str
    novelId: str
    title: str
    progress: Optional[int]


class ChapterSummaryData(TypedDict, total=False):
    """章节摘要数据"""
    id: str
    novelId: str
    chapterId: str
    chapterNumber: int
    chapterTitle: str
    summary: str


class WorldSettingData(TypedDict, total=False):
    """世界观设定数据"""
    id: str
    novelId: str
    name: str
    description: Optional[str]


class CharacterRelationData(TypedDict, total=False):
    """角色关系数据"""
    id: str
    novelId: str
    character1Id: str
    character2Id: str
    characterId: Optional[str]
    targetCharacterId: Optional[str]
    relationType: Optional[str]
    description: Optional[str]


class GovernancePackage(TypedDict, total=False):
    """治理包"""
    budget: Dict[str, Any]
    phase: str
    preGenerationContext: str
    gate: Dict[str, Any]


class ExecutionPlan(TypedDict, total=False):
    """七段执行剧本"""
    segments: List[Dict[str, Any]]
    total_beats: int
    estimated_words: int


class ReviewResult(TypedDict, total=False):
    """审阅结果"""
    score: int
    passed: bool
    issues: List[str]
    suggestions: List[str]
    action: str


class ContinueGateResult(TypedDict, total=False):
    """继续闸门结果"""
    canContinue: bool
    reason: Optional[str]
    checks: List[Dict[str, Any]]


class TensionStats(TypedDict, total=False):
    """张力统计"""
    average: float
    trend: str  # rising | stable | falling
    chapters: List[Dict[str, Any]]
