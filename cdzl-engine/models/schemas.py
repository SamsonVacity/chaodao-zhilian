"""
Pydantic 请求/响应模型
"""
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any


# ==================== LLM 路由模型 ====================

class GenerateRequest(BaseModel):
    """LLM 文本生成请求"""
    promptNodeKey: str = Field(..., description="提示词节点标识")
    inputParams: str = Field(default="{}", description="JSON 字符串形式的输入参数")
    model: str = Field(default="gpt-4o-mini", description="模型名称")
    responseFormat: Optional[Dict[str, str]] = Field(default=None, description="响应格式，如 {'type': 'json_object'}")


class UsageInfo(BaseModel):
    """Token 用量信息"""
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class GenerateResponse(BaseModel):
    """LLM 文本生成响应"""
    text: str = Field(..., description="生成文本")
    usage: UsageInfo = Field(default_factory=UsageInfo)
    model: str = Field(..., description="实际使用的模型")


class GenerateRawRequest(BaseModel):
    """LLM 原始文本生成请求（绕过 prompt node 查找）"""
    systemPrompt: Optional[str] = Field(default=None, description="系统提示词")
    userPrompt: str = Field(..., description="用户提示词")
    temperature: Optional[float] = Field(default=0.7, description="温度参数")
    maxTokens: Optional[int] = Field(default=2048, description="最大 token 数")
    responseFormat: Optional[str] = Field(default=None, description="响应格式，如 'json_object'")


class GenerateRawResponse(BaseModel):
    """LLM 原始文本生成响应"""
    text: str = Field(..., description="生成文本")
    usage: UsageInfo = Field(default_factory=UsageInfo)
    model: str = Field(..., description="实际使用的模型")


# ==================== 向量路由模型 ====================

class EmbedRequest(BaseModel):
    """文本向量化请求"""
    content: str = Field(..., description="待向量化的文本")
    model: str = Field(default="BAAI/bge-small-zh-v1.5", description="嵌入模型名称")


class EmbedResponse(BaseModel):
    """文本向量化响应"""
    vector_id: str = Field(..., description="向量唯一标识")
    dimensions: int = Field(..., description="向量维度")


class SearchRequest(BaseModel):
    """向量搜索请求"""
    query: str = Field(..., description="搜索查询文本")
    topK: int = Field(default=5, ge=1, le=100, description="返回结果数")
    indexId: str = Field(default="default", description="索引标识")


class SearchResult(BaseModel):
    """单条搜索结果"""
    id: str = Field(..., description="结果ID")
    score: float = Field(..., description="相似度分数")
    content: str = Field(..., description="匹配内容")


class SearchResponse(BaseModel):
    """向量搜索响应"""
    results: List[SearchResult] = Field(default_factory=list)


# ==================== Narrative 路由模型 ====================

class PacingRequest(BaseModel):
    """Pacing analysis request"""
    chapter_text: str = Field(..., description="章节文本")
    model: Optional[str] = Field(default=None, description="模型名称")


class PacingSection(BaseModel):
    """A single pacing section"""
    type: str = Field(default="medium", description="fast|medium|slow")
    start_position: int = Field(default=0)
    end_position: int = Field(default=0)
    description: str = Field(default="")
    word_count: int = Field(default=0)
    intensity: float = Field(default=0.5)


class PacingResponse(BaseModel):
    """Pacing analysis response"""
    overall_pacing: str = Field(default="medium")
    sections: List[PacingSection] = Field(default_factory=list)
    pacing_distribution: Dict[str, float] = Field(default_factory=dict)
    avg_sentence_length: int = Field(default=25)
    analysis: str = Field(default="")
    _total_chars: Optional[int] = None
    _paragraph_count: Optional[int] = None

    class Config:
        extra = "allow"


class TensionRequest(BaseModel):
    """Tension analysis request"""
    chapter_text: str = Field(..., description="章节文本")
    chapter_number: Optional[int] = Field(default=None, description="章节编号")
    model: Optional[str] = Field(default=None, description="模型名称")


class TensionPoint(BaseModel):
    """A single tension point on the curve"""
    position: float = Field(default=0.0, description="Normalized position 0-1")
    tension: float = Field(default=0.0, description="Tension value 0-10")
    label: str = Field(default="")
    event: str = Field(default="")


class TensionResponse(BaseModel):
    """Tension curve response"""
    chapter: str = Field(default="")
    tension_points: List[TensionPoint] = Field(default_factory=list)
    peak_tension: float = Field(default=0.0)
    peak_position: float = Field(default=0.0)
    avg_tension: float = Field(default=0.0)
    tension_range: Dict[str, float] = Field(default_factory=dict)
    curve_type: str = Field(default="wave")
    analysis: str = Field(default="")

    class Config:
        extra = "allow"


class BeatExtractionRequest(BaseModel):
    """Beat extraction request"""
    chapter_text: str = Field(..., description="章节文本")
    model: Optional[str] = Field(default=None, description="模型名称")


class NarrativeBeat(BaseModel):
    """A single narrative beat"""
    type: str = Field(default="setup", description="hook|setup|conflict|rising_action|climax|resolution|cliffhanger|revelation|character_moment")
    description: str = Field(default="")
    position_estimate: float = Field(default=0.0)
    characters_involved: List[str] = Field(default_factory=list)
    emotional_tone: str = Field(default="")
    importance: float = Field(default=0.5)


class BeatExtractionResponse(BaseModel):
    """Beat extraction response"""
    beats: List[NarrativeBeat] = Field(default_factory=list)
    beat_count: int = Field(default=0)
    dominant_beat_type: str = Field(default="")
    structure_summary: str = Field(default="")

    class Config:
        extra = "allow"


class StyleAnalysisRequest(BaseModel):
    """Style analysis request"""
    chapter_text: str = Field(..., description="章节文本")
    style_reference: Optional[str] = Field(default=None, description="参考风格文本")
    model: Optional[str] = Field(default=None, description="模型名称")


class StyleProfile(BaseModel):
    """Style profile details"""
    sentence_complexity: str = Field(default="moderate")
    vocabulary_level: str = Field(default="intermediate")
    narrative_voice: str = Field(default="third_person_limited")
    tone: str = Field(default="neutral")
    paragraph_density: str = Field(default="moderate")
    rhetoric_usage: str = Field(default="moderate")

    class Config:
        extra = "allow"


class StyleAnalysisResponse(BaseModel):
    """Style analysis response"""
    style_profile: StyleProfile = Field(default_factory=StyleProfile)
    consistency_score: float = Field(default=0.0)
    drift_detected: bool = Field(default=False)
    drift_details: List[Dict[str, Any]] = Field(default_factory=list)
    recommendations: List[str] = Field(default_factory=list)
    analysis: str = Field(default="")

    class Config:
        extra = "allow"


class EmotionDetectionRequest(BaseModel):
    """Emotion detection request"""
    chapter_text: str = Field(..., description="章节文本")
    model: Optional[str] = Field(default=None, description="模型名称")


class EmotionArcPoint(BaseModel):
    """A point in the emotion arc"""
    position: float = Field(default=0.0)
    emotion: str = Field(default="")
    intensity: float = Field(default=0.0)


class EmotionDetectionResponse(BaseModel):
    """Emotion detection response"""
    primary_emotion: str = Field(default="")
    emotion_distribution: Dict[str, float] = Field(default_factory=dict)
    intensity: float = Field(default=0.0)
    sentiment_score: float = Field(default=0.0)
    sentiment_label: str = Field(default="neutral")
    emotion_arc: List[EmotionArcPoint] = Field(default_factory=list)
    emotional_complexity: str = Field(default="moderate")
    analysis: str = Field(default="")

    class Config:
        extra = "allow"


# ==================== Manuscript 路由模型 ====================

class EntityExtractionRequest(BaseModel):
    """Entity extraction request"""
    text: str = Field(..., description="待分析文本")
    use_llm: bool = Field(default=True, description="是否使用LLM增强")
    model: Optional[str] = Field(default=None, description="模型名称")


class EntityItem(BaseModel):
    """A single extracted entity"""
    entity_type: str = Field(..., description="character|location|prop|organization")
    entity_name: str = Field(..., description="实体名称")
    entity_role: Optional[str] = Field(default=None, description="角色描述")
    position_start: Optional[int] = Field(default=None)
    position_end: Optional[int] = Field(default=None)
    context_snippet: Optional[str] = Field(default=None)
    first_appearance_context: Optional[str] = Field(default=None)

    class Config:
        extra = "allow"


class EntityExtractionResponse(BaseModel):
    """Entity extraction response"""
    entities: List[EntityItem] = Field(default_factory=list)
    total_count: int = Field(default=0)
    by_type: Dict[str, int] = Field(default_factory=dict)
    method: str = Field(default="regex")

    class Config:
        extra = "allow"


class BuildIndexRequest(BaseModel):
    """Build index request"""
    entities: List[Dict[str, Any]] = Field(..., description="实体列表")
    text: str = Field(default="", description="原文")
    index_name: str = Field(default="default", description="索引名称")


class BuildIndexResponse(BaseModel):
    """Build index response"""
    index_name: str = Field(default="default")
    total_entries: int = Field(default=0)
    index: Dict[str, Any] = Field(default_factory=dict)
    entity_types: Dict[str, int] = Field(default_factory=dict)

    class Config:
        extra = "allow"


class SearchIndexRequest(BaseModel):
    """Search index request"""
    query: str = Field(..., description="搜索查询")
    index: Dict[str, Any] = Field(..., description="索引数据")
    top_k: int = Field(default=10, ge=1, le=100, description="返回结果数")


class IndexSearchResult(BaseModel):
    """A single index search result"""
    entity_name: str = Field(default="")
    entity_type: str = Field(default="")
    total_occurrences: int = Field(default=0)
    occurrences: List[Dict[str, Any]] = Field(default_factory=list)
    score: float = Field(default=0.0)

    class Config:
        extra = "allow"


class SearchIndexResponse(BaseModel):
    """Search index response"""
    query: str = Field(default="")
    total_results: int = Field(default=0)
    results: List[IndexSearchResult] = Field(default_factory=list)

    class Config:
        extra = "allow"


# ==================== Governance 路由模型 ====================

class ContinuityCheckRequest(BaseModel):
    """Continuity check request"""
    previous_summary: str = Field(..., description="前一章摘要")
    current_summary: str = Field(..., description="当前章摘要")
    model: Optional[str] = Field(default=None, description="模型名称")


class ContinuityIssue(BaseModel):
    """A continuity issue"""
    type: str = Field(default="plot", description="character|timeline|location|plot|dialogue|prop")
    severity: str = Field(default="minor", description="critical|major|minor")
    description: str = Field(default="")
    previous_state: str = Field(default="")
    current_state: str = Field(default="")
    suggestion: str = Field(default="")

    class Config:
        extra = "allow"


class ContinuityCheckResponse(BaseModel):
    """Continuity check response"""
    is_consistent: bool = Field(default=True)
    consistency_score: float = Field(default=0.0)
    issues: List[ContinuityIssue] = Field(default_factory=list)
    timeline_check: Optional[Dict[str, Any]] = None
    character_check: Optional[Dict[str, Any]] = None
    summary: str = Field(default="")

    class Config:
        extra = "allow"


class BudgetCheckRequest(BaseModel):
    """Budget check request"""
    chapter_summary: str = Field(..., description="章节摘要")
    budget: Dict[str, Any] = Field(..., description="预算约束")
    model: Optional[str] = Field(default=None, description="模型名称")


class BudgetCheckItem(BaseModel):
    """A single budget check item"""
    constraint: str = Field(default="")
    target: str = Field(default="")
    actual: str = Field(default="")
    within_limit: bool = Field(default=True)
    deviation: str = Field(default="")

    class Config:
        extra = "allow"


class BudgetCheckResponse(BaseModel):
    """Budget check response"""
    within_budget: bool = Field(default=True)
    checks: List[BudgetCheckItem] = Field(default_factory=list)
    total_word_count: int = Field(default=0)
    scene_count: Optional[int] = None
    budget_usage_percent: float = Field(default=0.0)
    warnings: List[str] = Field(default_factory=list)
    summary: str = Field(default="")

    class Config:
        extra = "allow"


class QualityCheckRequest(BaseModel):
    """Quality check request"""
    chapter_text: str = Field(..., description="章节文本")
    chapter_summary: str = Field(default="", description="章节摘要")
    model: Optional[str] = Field(default=None, description="模型名称")


class QualityDimension(BaseModel):
    """A single quality dimension score"""
    name: str = Field(default="")
    score: float = Field(default=0.0)
    comment: str = Field(default="")
    suggestions: List[str] = Field(default_factory=list)

    class Config:
        extra = "allow"


class QualityCheckResponse(BaseModel):
    """Quality check response"""
    overall_score: float = Field(default=0.0)
    grade: str = Field(default="N/A")
    dimensions: List[QualityDimension] = Field(default_factory=list)
    strengths: List[str] = Field(default_factory=list)
    weaknesses: List[str] = Field(default_factory=list)
    priority_improvements: Optional[List[str]] = None
    summary: str = Field(default="")

    class Config:
        extra = "allow"


# ==================== Onboarding 路由模型 ====================

class ConceptGenerationRequest(BaseModel):
    """Concept generation request"""
    preferences: Optional[Dict[str, Any]] = Field(default=None, description="用户偏好")
    inspiration: Optional[str] = Field(default=None, description="灵感关键词")
    model: Optional[str] = Field(default=None, description="模型名称")


class ConceptGenerationResponse(BaseModel):
    """Concept generation response"""
    title_suggestion: str = Field(default="")
    core_concept: str = Field(default="")
    synopsis: str = Field(default="")
    genre_tags: List[str] = Field(default_factory=list)
    target_audience: str = Field(default="")
    unique_selling_points: List[str] = Field(default_factory=list)
    tone: str = Field(default="neutral")
    estimated_chapters: Optional[int] = None
    world_setting_type: Optional[str] = None
    protagonist_archetype: Optional[str] = None
    central_conflict: Optional[str] = None
    themes: Optional[List[str]] = None
    inspiration_sources: Optional[List[str]] = None

    class Config:
        extra = "allow"


class WorldGenerationRequest(BaseModel):
    """World generation request"""
    concept_summary: str = Field(default="", description="小说概念摘要")
    world_type: Optional[str] = Field(default=None, description="世界观类型")
    model: Optional[str] = Field(default=None, description="模型名称")


class WorldGenerationResponse(BaseModel):
    """World generation response"""
    world_name: str = Field(default="")
    world_type: str = Field(default="")
    geography: Optional[Dict[str, Any]] = None
    history: Optional[Dict[str, Any]] = None
    society: Optional[Dict[str, Any]] = None
    power_system: Optional[Dict[str, Any]] = None
    races_species: Optional[List[Dict[str, Any]]] = None
    atmosphere: Optional[str] = None
    conflicts: Optional[List[Dict[str, Any]]] = None
    unique_elements: Optional[List[str]] = None

    class Config:
        extra = "allow"


class CharacterGenerationRequest(BaseModel):
    """Character generation request"""
    concept_summary: str = Field(default="", description="小说概念摘要")
    world_summary: Optional[str] = Field(default=None, description="世界观摘要")
    character_count: Optional[str] = Field(default="5-8", description="期望角色数量")
    model: Optional[str] = Field(default=None, description="模型名称")


class CharacterGenerationResponse(BaseModel):
    """Character generation response"""
    characters: List[Dict[str, Any]] = Field(default_factory=list)
    total_count: int = Field(default=0)
    character_web_summary: str = Field(default="")
    balance_notes: Optional[str] = None

    class Config:
        extra = "allow"


class OutlineGenerationRequest(BaseModel):
    """Outline generation request"""
    concept_summary: Optional[str] = Field(default=None, description="小说概念摘要")
    world_summary: Optional[str] = Field(default=None, description="世界观摘要")
    characters_summary: Optional[str] = Field(default=None, description="角色信息摘要")
    total_chapters: Optional[int] = Field(default=50, description="目标章节数")
    model: Optional[str] = Field(default=None, description="模型名称")


class OutlineGenerationResponse(BaseModel):
    """Outline generation response"""
    outline_title: str = Field(default="")
    structure: str = Field(default="three_act")
    acts: List[Dict[str, Any]] = Field(default_factory=list)
    main_plot: Dict[str, Any] = Field(default_factory=dict)
    subplots: Optional[List[Dict[str, Any]]] = None
    foreshadowing_register: Optional[List[Dict[str, Any]]] = None
    pacing_map: Optional[Dict[str, Any]] = None
    ending_type: Optional[str] = None
    total_chapters: int = Field(default=50)

    class Config:
        extra = "allow"


# ==================== Evolution 路由模型 ====================

class SimulateBranchRequest(BaseModel):
    """Simulate branch request"""
    current_state: str = Field(..., description="当前情节状态描述")
    what_if_scenario: str = Field(..., description="如果...会怎样的假设")
    current_chapter: Optional[int] = Field(default=None, description="当前章节号")
    model: Optional[str] = Field(default=None, description="模型名称")


class BranchEvent(BaseModel):
    """An event in the branch"""
    sequence: int = Field(default=0)
    event: str = Field(default="")
    characters_affected: List[str] = Field(default_factory=list)
    immediate_consequence: str = Field(default="")
    emotional_impact: str = Field(default="")

    class Config:
        extra = "allow"


class AffectedCharacter(BaseModel):
    """A character affected by the branch"""
    name: str = Field(default="")
    original_path: str = Field(default="")
    branch_path: str = Field(default="")
    fate_change: str = Field(default="")

    class Config:
        extra = "allow"


class SimulateBranchResponse(BaseModel):
    """Simulate branch response"""
    branch_name: str = Field(default="")
    divergence_point: str = Field(default="")
    divergence_chapter: Optional[int] = None
    alternative_events: List[BranchEvent] = Field(default_factory=list)
    affected_characters: List[AffectedCharacter] = Field(default_factory=list)
    timeline_divergence: Optional[str] = None
    new_ending_possibility: str = Field(default="")
    ripple_effects: List[str] = Field(default_factory=list)
    plausibility_score: Optional[float] = None
    thematic_consistency: Optional[str] = None
    recommended: Optional[bool] = None
    recommendation_reason: Optional[str] = None

    class Config:
        extra = "allow"


class AnalyzeConsequencesRequest(BaseModel):
    """Analyze consequences request"""
    original_path: str = Field(default="", description="原始路线描述")
    branch_data: Optional[Dict[str, Any]] = Field(default=None, description="分支路线数据")
    model: Optional[str] = Field(default=None, description="模型名称")


class AnalyzeConsequencesResponse(BaseModel):
    """Analyze consequences response"""
    consequence_analysis: Dict[str, Any] = Field(default_factory=dict)
    comparison: Optional[Dict[str, Any]] = None
    risk_assessment: Optional[Dict[str, Any]] = None
    net_benefit_score: float = Field(default=0.0)
    verdict: str = Field(default="not_recommended")
    verdict_reason: str = Field(default="")
    cascade_effects: Optional[List[Dict[str, Any]]] = None

    class Config:
        extra = "allow"


# ==================== Character 路由模型 ====================

class ReviewArcRequest(BaseModel):
    """Role arc review request"""
    chapter_content: str = Field(..., description="章节内容")
    character_info: str = Field(..., description="角色信息（名称、背景、当前弧光阶段等）")
    model: Optional[str] = Field(default=None, description="模型名称")


class ArcIssue(BaseModel):
    """A single arc issue"""
    type: str = Field(default="inconsistency", description="inconsistency|regression|stagnation|acceleration")
    severity: str = Field(default="minor", description="critical|major|minor")
    description: str = Field(default="")
    expected_behavior: str = Field(default="")
    actual_behavior: str = Field(default="")
    suggestion: str = Field(default="")

    class Config:
        extra = "allow"


class ReviewArcResponse(BaseModel):
    """Role arc review response"""
    arc_stage: str = Field(default="unknown", description="当前弧光阶段")
    arc_health: str = Field(default="moderate", description="healthy|moderate|broken")
    arc_progression: float = Field(default=0.0, description="弧光推进程度 0-1")
    issues: List[ArcIssue] = Field(default_factory=list)
    strengths: List[str] = Field(default_factory=list)
    recommendations: List[str] = Field(default_factory=list)
    summary: str = Field(default="")

    class Config:
        extra = "allow"


class CheckConsistencyRequest(BaseModel):
    """Character consistency check request"""
    chapter_content: str = Field(..., description="章节内容")
    character_profile: str = Field(..., description="角色档案（性格、背景、语言风格等）")
    previous_appearances: Optional[str] = Field(default=None, description="之前出场内容摘要")
    model: Optional[str] = Field(default=None, description="模型名称")


class ConsistencyIssue(BaseModel):
    """A single consistency issue"""
    category: str = Field(default="behavior", description="behavior|dialogue|motivation|knowledge|ability|appearance")
    severity: str = Field(default="minor", description="critical|major|minor")
    description: str = Field(default="")
    expected: str = Field(default="")
    actual: str = Field(default="")
    suggestion: str = Field(default="")

    class Config:
        extra = "allow"


class CheckConsistencyResponse(BaseModel):
    """Character consistency check response"""
    is_consistent: bool = Field(default=True)
    consistency_score: float = Field(default=0.0)
    issues: List[ConsistencyIssue] = Field(default_factory=list)
    consistent_aspects: List[str] = Field(default_factory=list)
    summary: str = Field(default="")

    class Config:
        extra = "allow"


class UpdateStateRequest(BaseModel):
    """Character state update suggestion request"""
    chapter_content: str = Field(..., description="章节内容")
    character_current_state: str = Field(..., description="角色当前状态描述")
    character_name: str = Field(default="", description="角色名称")
    model: Optional[str] = Field(default=None, description="模型名称")


class StateChange(BaseModel):
    """A suggested state change"""
    attribute: str = Field(default="", description="状态属性名")
    previous_value: str = Field(default="")
    suggested_value: str = Field(default="")
    reason: str = Field(default="")
    confidence: float = Field(default=0.5)

    class Config:
        extra = "allow"


class UpdateStateResponse(BaseModel):
    """Character state update suggestion response"""
    character_name: str = Field(default="")
    suggested_state: Dict[str, Any] = Field(default_factory=dict)
    changes: List[StateChange] = Field(default_factory=list)
    emotional_shift: Optional[str] = None
    relationship_updates: Optional[List[Dict[str, Any]]] = None
    new_traits: Optional[List[str]] = None
    lost_traits: Optional[List[str]] = None
    summary: str = Field(default="")

    class Config:
        extra = "allow"


# ==================== Plot 路由模型 ====================

class CheckCoherenceRequest(BaseModel):
    """Plot coherence check request"""
    chapter_content: str = Field(..., description="章节内容")
    plot_outline: str = Field(..., description="情节大纲或预期走向")
    previous_events: Optional[str] = Field(default=None, description="之前的关键事件")
    model: Optional[str] = Field(default=None, description="模型名称")


class CoherenceGap(BaseModel):
    """A plot coherence gap"""
    location: str = Field(default="", description="问题出现的位置描述")
    type: str = Field(default="logic_flaw", description="logic_flaw|causality_break|contradiction|pacing_issue|missing_motivation")
    severity: str = Field(default="minor", description="critical|major|minor")
    description: str = Field(default="")
    suggestion: str = Field(default="")

    class Config:
        extra = "allow"


class CheckCoherenceResponse(BaseModel):
    """Plot coherence check response"""
    is_coherent: bool = Field(default=True)
    coherence_score: float = Field(default=0.0)
    gaps: List[CoherenceGap] = Field(default_factory=list)
    plot_threads: List[Dict[str, Any]] = Field(default_factory=list)
    causality_chain: Optional[str] = None
    summary: str = Field(default="")

    class Config:
        extra = "allow"


class CheckForeshadowClosureRequest(BaseModel):
    """Foreshadow closure check request"""
    chapter_content: str = Field(..., description="章节内容")
    foreshadowing_register: str = Field(..., description="伏笔登记表（已铺设和已闭合的伏笔列表）")
    model: Optional[str] = Field(default=None, description="模型名称")


class ForeshadowItem(BaseModel):
    """A single foreshadowing item status"""
    id: str = Field(default="")
    description: str = Field(default="")
    planted_in: Optional[str] = None
    status: str = Field(default="open", description="open|hinted|closed|abandoned")
    closure_quality: Optional[str] = None
    note: str = Field(default="")

    class Config:
        extra = "allow"


class CheckForeshadowClosureResponse(BaseModel):
    """Foreshadow closure check response"""
    total_planted: int = Field(default=0)
    total_closed: int = Field(default=0)
    closure_rate: float = Field(default=0.0)
    items: List[ForeshadowItem] = Field(default_factory=list)
    new_foreshadowing_detected: List[str] = Field(default_factory=list)
    overdue_foreshadowing: List[str] = Field(default_factory=list)
    summary: str = Field(default="")

    class Config:
        extra = "allow"


class SuggestPlotPointsRequest(BaseModel):
    """Plot point suggestion request"""
    chapter_content: str = Field(..., description="当前章节内容")
    plot_context: str = Field(..., description="情节上下文（大纲、前一章摘要等）")
    target_direction: Optional[str] = Field(default=None, description="期望的情节方向")
    model: Optional[str] = Field(default=None, description="模型名称")


class PlotPointSuggestion(BaseModel):
    """A single plot point suggestion"""
    title: str = Field(default="")
    type: str = Field(default="event", description="event|twist|conflict|resolution|revelation|transition")
    description: str = Field(default="")
    expected_impact: str = Field(default="")
    characters_involved: List[str] = Field(default_factory=list)
    priority: str = Field(default="medium", description="high|medium|low")
    rationale: str = Field(default="")

    class Config:
        extra = "allow"


class SuggestPlotPointsResponse(BaseModel):
    """Plot point suggestion response"""
    suggestions: List[PlotPointSuggestion] = Field(default_factory=list)
    narrative_momentum: Optional[str] = None
    potential_conflicts: Optional[List[str]] = None
    summary: str = Field(default="")

    class Config:
        extra = "allow"


# ==================== 通用模型 ====================

class HealthResponse(BaseModel):
    """健康检查响应"""
    status: str = "ok"
    service: str = "cdzl-engine"
    version: str = "1.0.0"
