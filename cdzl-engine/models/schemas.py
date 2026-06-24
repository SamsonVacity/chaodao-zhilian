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
    indexId: str = Field(default="default", description="目标索引标识")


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


# ==================== Evolution (New) 路由模型 ====================

class ExtractActionsRequest(BaseModel):
    """Extract evolution actions from chapter text"""
    chapter_text: str = Field(..., description="章节文本")
    novel_id: str = Field(..., description="小说ID")
    chapter_number: int = Field(..., description="章节编号")
    model: Optional[str] = Field(default=None, description="模型名称")


class EvolutionAction(BaseModel):
    """A single evolution action"""
    action_type: str = Field(default="SET_SCENE_STATE", description="SET_SCENE_STATE|SET_EMOTIONAL_RESIDUE|COMPLETE_EVENT")
    payload: Dict[str, Any] = Field(default_factory=dict)
    confidence: float = Field(default=0.5)


class ExtractActionsResponse(BaseModel):
    """Extract evolution actions response"""
    actions: List[EvolutionAction] = Field(default_factory=list)
    total_actions: int = Field(default=0)
    chapter_number: int = Field(default=0)

    class Config:
        extra = "allow"


class GateCheckRequest(BaseModel):
    """Gate check request"""
    novel_id: str = Field(..., description="小说ID")
    chapter_number: int = Field(..., description="章节编号")
    outline: str = Field(..., description="章节大纲")
    model: Optional[str] = Field(default=None, description="模型名称")


class GateViolation(BaseModel):
    """A gate violation"""
    type: str = Field(default="dead_character", description="dead_character|unresolved_action|repeated_event|pov_leak")
    severity: str = Field(default="warning", description="block|warning")
    description: str = Field(default="")
    suggestion: str = Field(default="")

    class Config:
        extra = "allow"


class GateCheckResponse(BaseModel):
    """Gate check response"""
    is_blocked: bool = Field(default=False)
    violations: List[GateViolation] = Field(default_factory=list)
    fix_plan: str = Field(default="")

    class Config:
        extra = "allow"


class ReplayEvolutionRequest(BaseModel):
    """Replay evolution request"""
    novel_id: str = Field(..., description="小说ID")
    target_chapter: int = Field(..., description="目标章节编号")


class ReplayEvolutionResponse(BaseModel):
    """Replay evolution response"""
    novel_id: str = Field(default="")
    target_chapter: int = Field(default=0)
    replayed_states: int = Field(default=0)
    actions_applied: int = Field(default=0)
    final_state: Dict[str, Any] = Field(default_factory=dict)

    class Config:
        extra = "allow"


# ==================== Governance (New) 路由模型 ====================

class EvaluateGovernanceRequest(BaseModel):
    """Evaluate chapter governance request"""
    novel_id: str = Field(..., description="小说ID")
    chapter_number: int = Field(..., description="章节编号")
    chapter_content: str = Field(..., description="章节内容")
    book_promise: str = Field(default="", description="书籍承诺")
    core_question: str = Field(default="", description="核心问题")
    theme_anchors: List[str] = Field(default_factory=list, description="主题锚点")
    model: Optional[str] = Field(default=None, description="模型名称")


class GovernanceIssue(BaseModel):
    """A governance issue"""
    type: str = Field(default="promise_drift", description="promise_drift|premature_resolution|storyline_inflation|theme_deviation")
    severity: str = Field(default="warning", description="critical|warning|info")
    description: str = Field(default="")
    suggestion: str = Field(default="")

    class Config:
        extra = "allow"


class EvaluateGovernanceResponse(BaseModel):
    """Evaluate governance response"""
    issues: List[GovernanceIssue] = Field(default_factory=list)
    promise_drift_score: float = Field(default=0.0)
    premature_resolution_detected: bool = Field(default=False)
    storyline_inflation: bool = Field(default=False)
    overall_health: str = Field(default="healthy", description="healthy|warning|critical")

    class Config:
        extra = "allow"


class CalculateBudgetRequest(BaseModel):
    """Calculate chapter budget request"""
    novel_id: str = Field(..., description="小说ID")
    chapter_number: int = Field(..., description="章节编号")
    total_chapters: int = Field(default=50, description="总章节数")
    phase: str = Field(default="auto", description="opening|development|convergence|finale|auto")
    model: Optional[str] = Field(default=None, description="模型名称")


class ChapterBudget(BaseModel):
    """Chapter budget constraints"""
    max_new_storylines: int = Field(default=2)
    debt_closures_allowed: int = Field(default=1)
    allowed_reveal_level: int = Field(default=2)
    phase: str = Field(default="development")
    phase_description: str = Field(default="")
    max_word_count: int = Field(default=5000)
    recommended_scenes: int = Field(default=3)
    max_characters: int = Field(default=7)

    class Config:
        extra = "allow"


class CalculateBudgetResponse(BaseModel):
    """Calculate budget response"""
    chapter_number: int = Field(default=0)
    budget: ChapterBudget = Field(default_factory=ChapterBudget)

    class Config:
        extra = "allow"


# ==================== Memory (New) 路由模型 ====================

class BuildProjectionRequest(BaseModel):
    """Build character projection request"""
    novel_id: str = Field(..., description="小说ID")
    character_id: str = Field(..., description="角色ID")
    chapter_number: int = Field(..., description="章节编号")
    atoms_json: str = Field(default="[]", description="记忆原子JSON字符串")
    model: Optional[str] = Field(default=None, description="模型名称")


class BuildProjectionResponse(BaseModel):
    """Build character projection response"""
    character_id: str = Field(default="")
    chapter_number: int = Field(default=0)
    public_face: str = Field(default="")
    core_belief: str = Field(default="")
    taboos: List[str] = Field(default_factory=list)
    traumas: List[str] = Field(default_factory=list)
    drives: List[str] = Field(default_factory=list)
    voice_fingerprint: str = Field(default="")
    active_wounds: List[str] = Field(default_factory=list)
    narrative_debts: List[str] = Field(default_factory=list)

    class Config:
        extra = "allow"


class CompileContextRequest(BaseModel):
    """Compile T0/T1/T2/T3 context request"""
    novel_id: str = Field(..., description="小说ID")
    chapter_number: int = Field(..., description="章节编号")
    character_ids: List[str] = Field(default_factory=list, description="角色ID列表")
    t0_data: str = Field(default="{}", description="T0层数据JSON")
    t1_data: str = Field(default="{}", description="T1层数据JSON")
    model: Optional[str] = Field(default=None, description="模型名称")


class CompileContextResponse(BaseModel):
    """Compile context response"""
    novel_id: str = Field(default="")
    chapter_number: int = Field(default=0)
    t0_lock: Dict[str, Any] = Field(default_factory=dict)
    t1_context: Dict[str, Any] = Field(default_factory=dict)
    t2_context: Dict[str, Any] = Field(default_factory=dict)
    t3_context: Dict[str, Any] = Field(default_factory=dict)

    class Config:
        extra = "allow"


# ==================== Narrative (New) 路由模型 ====================

class ExtractFactsRequest(BaseModel):
    """Extract narrative facts from chapter"""
    novel_id: str = Field(..., description="小说ID")
    chapter_number: int = Field(..., description="章节编号")
    chapter_content: str = Field(..., description="章节内容")
    model: Optional[str] = Field(default=None, description="模型名称")


class NarrativeFactItem(BaseModel):
    """A single narrative fact"""
    fact_type: str = Field(default="event", description="event|character_state|relationship|knowledge|location")
    subject: str = Field(default="")
    predicate: str = Field(default="")
    object: str = Field(default="")
    confidence: float = Field(default=0.5)

    class Config:
        extra = "allow"


class ExtractFactsResponse(BaseModel):
    """Extract facts response"""
    facts: List[NarrativeFactItem] = Field(default_factory=list)
    total_facts: int = Field(default=0)
    chapter_number: int = Field(default=0)

    class Config:
        extra = "allow"


class BuildStateLockRequest(BaseModel):
    """Build narrative state lock request"""
    novel_id: str = Field(..., description="小说ID")
    chapter_number: int = Field(..., description="章节编号")
    facts_json: str = Field(default="[]", description="叙事事实JSON")
    debts_json: str = Field(default="[]", description="叙事债务JSON")
    model: Optional[str] = Field(default=None, description="模型名称")


class BuildStateLockResponse(BaseModel):
    """Build state lock response"""
    novel_id: str = Field(default="")
    chapter_number: int = Field(default=0)
    locked_facts: List[Dict[str, Any]] = Field(default_factory=list)
    active_debts: List[Dict[str, Any]] = Field(default_factory=list)
    scene_state: Dict[str, Any] = Field(default_factory=dict)
    summary: str = Field(default="")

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


# ==================== Worldline 路由模型 ====================

class CheckpointNodeDTO(BaseModel):
    """世界线图中的节点（checkpoint）"""
    id: str = Field(default="")
    novel_id: str = Field(default="")
    label: str = Field(default="")
    chapter: Optional[int] = None
    summary: str = Field(default="")
    branch_id: Optional[str] = None
    parent_checkpoint_id: Optional[str] = None
    created_at: Optional[str] = None
    is_deleted: bool = Field(default=False)
    metadata: Dict[str, Any] = Field(default_factory=dict)

    class Config:
        extra = "allow"


class CheckpointEdgeDTO(BaseModel):
    """世界线图中的边"""
    id: str = Field(default="")
    source_checkpoint_id: str = Field(default="")
    target_checkpoint_id: str = Field(default="")
    label: str = Field(default="")
    branch_id: Optional[str] = None
    transition_type: str = Field(default="linear")

    class Config:
        extra = "allow"


class BranchInfoDTO(BaseModel):
    """分支信息"""
    id: str = Field(default="")
    novel_id: str = Field(default="")
    name: str = Field(default="")
    description: str = Field(default="")
    storyline_id: Optional[str] = None
    parent_branch_id: Optional[str] = None
    root_checkpoint_id: Optional[str] = None
    is_active: bool = Field(default=True)
    is_merged: bool = Field(default=False)
    merged_into_branch_id: Optional[str] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None

    class Config:
        extra = "allow"


class WorldlineGraphDTO(BaseModel):
    """世界线图完整数据"""
    novel_id: str = Field(default="")
    nodes: List[CheckpointNodeDTO] = Field(default_factory=list)
    edges: List[CheckpointEdgeDTO] = Field(default_factory=list)
    branches: List[BranchInfoDTO] = Field(default_factory=list)
    current_checkpoint_id: Optional[str] = None
    current_branch_id: Optional[str] = None
    total_checkpoints: int = Field(default=0)
    total_branches: int = Field(default=0)

    class Config:
        extra = "allow"


class CreateCheckpointRequest(BaseModel):
    """创建 checkpoint 请求"""
    label: str = Field(..., description="checkpoint 标签")
    chapter: Optional[int] = Field(default=None, description="章节号")
    summary: str = Field(default="", description="摘要")
    branch_id: Optional[str] = Field(default=None, description="所属分支 ID")
    parent_checkpoint_id: Optional[str] = Field(default=None, description="父 checkpoint ID")
    metadata: Optional[Dict[str, Any]] = Field(default=None, description="附加元数据")


class CreateCheckpointResponse(BaseModel):
    """创建 checkpoint 响应"""
    checkpoint: CheckpointNodeDTO = Field(default_factory=CheckpointNodeDTO)
    message: str = Field(default="checkpoint 已创建")

    class Config:
        extra = "allow"


class CreateBranchRequest(BaseModel):
    """创建分支请求"""
    name: str = Field(..., description="分支名称")
    description: str = Field(default="", description="分支描述")
    storyline_id: Optional[str] = Field(default=None, description="关联的故事线 ID")
    parent_branch_id: Optional[str] = Field(default=None, description="父分支 ID")
    root_checkpoint_id: Optional[str] = Field(default=None, description="根 checkpoint ID")


class CreateBranchResponse(BaseModel):
    """创建分支响应"""
    branch: BranchInfoDTO = Field(default_factory=BranchInfoDTO)
    created_at: Optional[str] = None

    class Config:
        extra = "allow"


class UpdateBranchRequest(BaseModel):
    """更新分支请求"""
    name: Optional[str] = Field(default=None, description="新分支名称")
    description: Optional[str] = Field(default=None, description="新分支描述")
    storyline_id: Optional[str] = Field(default=None, description="关联的故事线 ID")


class MergeBranchRequest(BaseModel):
    """合并分支请求"""
    target_branch_name: str = Field(default="main", description="目标分支名称")
    name: Optional[str] = Field(default=None, description="合并 checkpoint 名称")
    description: Optional[str] = Field(default=None, description="合并 checkpoint 描述")


class CheckoutResponse(BaseModel):
    """checkout 响应"""
    stash_id: str = Field(default="")
    restored_chapters: int = Field(default=0)
    deleted_chapters: int = Field(default=0)
    message: str = Field(default="checkout 完成")


class HardResetResponse(BaseModel):
    """hard reset 响应"""
    stash_id: str = Field(default="")
    restored_chapters: int = Field(default=0)
    deleted_chapters: int = Field(default=0)
    message: str = Field(default="hard_reset 完成")


# ==================== Trace 路由模型 ====================

class TraceDTO(BaseModel):
    trace_id: str = Field(default="")
    node_type: str = Field(default="")
    operation: str = Field(default="")
    input_summary: str = Field(default="")
    output_summary: str = Field(default="")
    score: Optional[float] = None
    violations: List[str] = Field(default_factory=list)
    duration_ms: int = Field(default=0)
    timestamp: str = Field(default="")


class TraceListResponse(BaseModel):
    traces: List[TraceDTO] = Field(default_factory=list)
    total: int = Field(default=0)


class TraceStatsDTO(BaseModel):
    total_traces: int = Field(default=0)
    by_node_type: Dict[str, int] = Field(default_factory=dict)
    by_operation: Dict[str, int] = Field(default_factory=dict)
    avg_score: Optional[float] = None
    avg_duration_ms: float = Field(default=0.0)


class AiTraceSummaryDTO(BaseModel):
    trace_id: str = Field(default="")
    novel_id: str = Field(default="")
    operation: str = Field(default="ai_call")
    started_at: str = Field(default="")
    last_at: str = Field(default="")
    span_count: int = Field(default=0)
    error_count: int = Field(default=0)


class AiTraceListResponse(BaseModel):
    traces: List[AiTraceSummaryDTO] = Field(default_factory=list)
    total: int = Field(default=0)


class AiTraceSpanDTO(BaseModel):
    trace_id: str = Field(default="")
    span_id: str = Field(default="")
    parent_span_id: Optional[str] = None
    novel_id: str = Field(default="")
    operation: str = Field(default="ai_call")
    phase: str = Field(default="")
    node_id: Optional[str] = None
    node_type: Optional[str] = None
    contract_key: Optional[str] = None
    contract_version: Optional[str] = None
    source: Optional[str] = None
    model: Optional[str] = None
    generation_profile: Optional[str] = None
    variables_hash: Optional[str] = None
    variables_preview: Any = None
    prompt_hash: Optional[str] = None
    prompt_preview: Any = None
    response_hash: Optional[str] = None
    response_preview: Any = None
    token_input: Optional[int] = None
    token_output: Optional[int] = None
    latency_ms: Optional[int] = None
    error: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)
    created_at: str = Field(default="")


class AiTraceTimelineResponse(BaseModel):
    trace_id: str = Field(default="")
    spans: List[AiTraceSpanDTO] = Field(default_factory=list)
    total: int = Field(default=0)


class AiStageDTO(BaseModel):
    stage: str = Field(default="")
    stage_label: str = Field(default="")
    cnt: int = Field(default=0)


class AiStageListResponse(BaseModel):
    stages: List[AiStageDTO] = Field(default_factory=list)
    total: int = Field(default=0)


class StageDefDTO(BaseModel):
    key: str = Field(default="")
    label: str = Field(default="")
    domain: str = Field(default="")
    semantic: str = Field(default="")


class StageTaxonomyResponse(BaseModel):
    stages: List[StageDefDTO] = Field(default_factory=list)


# ==================== Context 路由模型 ====================

class SceneDirectorAnalyzeRequest(BaseModel):
    """场景导演分析请求"""
    outline: str = Field(..., description="章节大纲")
    chapter_number: Optional[int] = Field(default=None, description="章节号")
    model: Optional[str] = Field(default=None, description="模型名称")


class SceneDirectorAnalyzeResponse(BaseModel):
    """场景导演分析响应"""
    scenes: List[Dict[str, Any]] = Field(default_factory=list)
    scene_count: int = Field(default=0)
    suggested_pacing: str = Field(default="")
    key_moments: List[str] = Field(default_factory=list)
    _raw_text: Optional[str] = None

    class Config:
        extra = "allow"


class ContextRetrieveRequest(BaseModel):
    """上下文检索请求"""
    outline: str = Field(..., description="章节大纲")
    chapter_number: int = Field(default=1, description="章节号")
    max_tokens: int = Field(default=3000, ge=500, le=15000, description="Token上限")
    scene_director_result: Optional[Dict[str, Any]] = Field(default=None, description="场景分析结果")
    model: Optional[str] = Field(default=None, description="模型名称")


class ContextRetrieveResponse(BaseModel):
    """上下文检索响应"""
    layer1: Dict[str, Any] = Field(default_factory=dict)
    layer2: Dict[str, Any] = Field(default_factory=dict)
    layer3: Dict[str, Any] = Field(default_factory=dict)
    token_usage: Dict[str, Any] = Field(default_factory=dict)


# ==================== Character Scheduler 路由模型 ====================

class CharacterInput(BaseModel):
    """角色输入模型"""
    id: str = Field(..., description="角色ID")
    name: str = Field(..., description="角色名称")
    importance: str = Field(..., description="重要性: protagonist/major/minor/background")
    activity_count: int = Field(default=0, description="出场次数")
    last_appearance_chapter: int = Field(default=0, description="最后出场章节")
    mental_state: str = Field(default="NORMAL", description="心理状态")
    mental_state_reason: str = Field(default="", description="心理状态原因")
    verbal_tic: str = Field(default="", description="口头禅")
    idle_behavior: str = Field(default="", description="待机动作")


class ScheduleRequest(BaseModel):
    """调度请求"""
    novel_id: Optional[str] = Field(default=None, description="小说ID")
    outline: str = Field(..., description="章节大纲")
    characters: List[CharacterInput] = Field(..., description="可用角色列表")
    max_characters: int = Field(default=7, ge=1, le=15, description="最大角色数")
    current_chapter: int = Field(default=1, ge=1, description="当前章节号")
    max_tokens: int = Field(default=5000, ge=500, le=15000, description="Token预算上限")
    mentioned_names: List[str] = Field(default_factory=list, description="大纲中明确提到的角色名")


class CharacterOutput(BaseModel):
    """角色输出模型"""
    id: str = Field(default="")
    name: str = Field(default="")
    importance: str = Field(default="")
    activity_count: int = Field(default=0)
    mental_state: str = Field(default="")
    verbal_tic: str = Field(default="")
    idle_behavior: str = Field(default="")
    is_mentioned: bool = Field(default=False)
    is_selected: bool = Field(default=False)
    is_recently_appeared: bool = Field(default=False)
    reject_reason: Optional[str] = Field(default=None)


class ScheduleResponse(BaseModel):
    """调度响应"""
    selected_characters: List[CharacterOutput] = Field(default_factory=list)
    rejected_characters: List[CharacterOutput] = Field(default_factory=list)
    generated_context: str = Field(default="")
    total_tokens: int = Field(default=0)
    scheduling_log: List[str] = Field(default_factory=list)


# ==================== Narrative Engine 路由模型 ====================

class SurfaceCatalogResponse(BaseModel):
    """API 能力族目录响应"""
    version: str = Field(default="1.0.0")
    modules: Dict[str, Any] = Field(default_factory=dict)

    class Config:
        extra = "allow"


class StoryEvolutionResponse(BaseModel):
    """故事演进读模型响应"""
    novel_id: str = Field(default="")
    lifecycle: Dict[str, Any] = Field(default_factory=dict)
    storylines: List[Dict[str, Any]] = Field(default_factory=list)
    arcs: List[Dict[str, Any]] = Field(default_factory=list)
    chronicles: List[Dict[str, Any]] = Field(default_factory=list)
    chapter_digests: List[Dict[str, Any]] = Field(default_factory=list)
    foreshadow_status: Dict[str, int] = Field(default_factory=dict)

    class Config:
        extra = "allow"


class PersonaVoiceResponse(BaseModel):
    """角色声线响应"""
    character_id: str = Field(default="")
    novel_id: str = Field(default="")
    voice_anchor: Dict[str, Any] = Field(default_factory=dict)
    dialogue_stats: Dict[str, Any] = Field(default_factory=dict)
    emotion_range: List[str] = Field(default_factory=list)
    relationship_voices: Dict[str, Any] = Field(default_factory=dict)

    class Config:
        extra = "allow"


# ==================== Guardrails 路由模型 ====================

class GuardrailRequest(BaseModel):
    """质量护栏检查请求"""
    text: str = Field(..., description="待检查的章节文本")
    context: Optional[Dict[str, Any]] = Field(default=None, description="上下文信息（角色掩码、阶段等）")
    chapter_number: Optional[int] = Field(default=None, description="章节号")
    total_chapters: Optional[int] = Field(default=None, description="总章节数")


class GuardrailSingleRequest(BaseModel):
    """单个护栏检查请求"""
    text: str = Field(..., description="待检查的章节文本")
    guardrail_name: str = Field(..., description="护栏名称: language_style|character_consistency|plot_density|rhythm|viewpoint|macro_pacing|naming")
    context: Optional[Dict[str, Any]] = Field(default=None, description="上下文信息")


class GuardrailResultResponse(BaseModel):
    """单个护栏结果"""
    name: str = Field(default="")
    score: float = Field(default=100.0)
    issues: List[str] = Field(default_factory=list)
    suggestions: List[str] = Field(default_factory=list)
    weight: float = Field(default=0.0)
    weighted_score: float = Field(default=0.0)
    details: Dict[str, Any] = Field(default_factory=dict)

    class Config:
        extra = "allow"


class QualityReportResponse(BaseModel):
    """质量报告汇总响应"""
    overall_score: float = Field(default=0.0)
    grade: str = Field(default="N/A")
    passed: bool = Field(default=False)
    total_issues: int = Field(default=0)
    total_suggestions: int = Field(default=0)
    results: List[GuardrailResultResponse] = Field(default_factory=list)


class GuardrailListItem(BaseModel):
    """护栏列表项"""
    name: str = Field(default="")
    weight: float = Field(default=0.0)
    weight_percent: str = Field(default="0%")


class GuardrailListResponse(BaseModel):
    """护栏列表响应"""
    guardrails: List[Dict[str, Any]] = Field(default_factory=list)
    total: int = Field(default=0)
    total_weight: float = Field(default=0.0)


# ==================== Engine Core 领域模型 ====================

class CharacterMaskDTO(BaseModel):
    """角色掩码（frozen snapshot）"""
    character_id: str = Field(default="")
    public_face: str = Field(default="")
    core_belief: str = Field(default="")
    taboos: List[str] = Field(default_factory=list)
    active_wounds: List[Dict[str, Any]] = Field(default_factory=list)
    drives: List[str] = Field(default_factory=list)


class EmotionLedgerDTO(BaseModel):
    """情感账本"""
    wound_count: int = Field(default=0)
    significant_wounds: int = Field(default=0)
    boon_count: int = Field(default=0)
    power_shift_count: int = Field(default=0)
    open_loop_count: int = Field(default=0)
    urgent_loops: int = Field(default=0)
    emotional_balance: float = Field(default=0.0)


class CheckpointDTO(BaseModel):
    """检查点"""
    id: str = Field(default="")
    chapter_number: int = Field(default=0)
    trigger_type: str = Field(default="manual")
    parent_id: Optional[str] = Field(default=None)
    story_state: Dict[str, Any] = Field(default_factory=dict)
    character_masks: Dict[str, Dict[str, Any]] = Field(default_factory=dict)
    emotion_ledger: Dict[str, Any] = Field(default_factory=dict)
    active_foreshadows: List[Dict[str, Any]] = Field(default_factory=list)
    created_at: Optional[str] = Field(default=None)


class CheckpointStoreDTO(BaseModel):
    """检查点存储概览"""
    novel_id: str = Field(default="")
    total_checkpoints: int = Field(default=0)
    head: Optional[str] = Field(default=None)
    checkpoints: List[Dict[str, Any]] = Field(default_factory=list)


class ContextAssemblyRequest(BaseModel):
    """上下文组装请求"""
    novel_id: str = Field(..., description="小说ID")
    chapter_number: int = Field(..., description="章节号")
    token_budget: int = Field(default=6000, ge=500, le=30000, description="Token预算")
    phase: Optional[str] = Field(default=None, description="故事阶段: opening|development|convergence|finale")
    character_masks: Optional[List[Dict[str, Any]]] = Field(default=None, description="角色掩码列表")
    recent_summaries: Optional[List[str]] = Field(default=None, description="近期章节摘要")
    active_storylines: Optional[List[Dict[str, Any]]] = Field(default=None, description="活跃故事线")
    knowledge_triples: Optional[List[List[str]]] = Field(default=None, description="知识三元组")
    vector_results: Optional[List[Dict[str, Any]]] = Field(default=None, description="向量检索结果")


class ContextAssemblyResponse(BaseModel):
    """上下文组装响应"""
    t0_text: str = Field(default="")
    t1_text: str = Field(default="")
    t2_text: str = Field(default="")
    t3_text: str = Field(default="")
    full_context: str = Field(default="")
    total_estimated_tokens: int = Field(default=0)
    budget_used: int = Field(default=0)
    budget_total: int = Field(default=0)
    compression_applied: List[str] = Field(default_factory=list)


# ==================== P3: Novels 模型 ====================

class NovelResponse(BaseModel):
    id: str = ""
    user_id: str = ""
    title: str = ""
    slug: str = ""
    author: str = "未知作者"
    target_chapters: int = 0
    premise: str = ""
    autopilot_status: str = "stopped"
    auto_approve_mode: int = 0
    current_stage: str = "planning"
    current_act: int = 0
    current_chapter_in_act: int = 0
    max_auto_chapters: int = 9999
    current_auto_chapters: int = 0
    last_chapter_tension: int = 0
    beats_completed: int = 0
    created_at: str = ""
    updated_at: str = ""


class NovelStatisticsResponse(BaseModel):
    total_chapters: int = 0
    total_words: int = 0
    character_count: int = 0
    foreshadow_count: int = 0
    avg_tension: float = 0
    drafts_count: int = 0
    completed_chapters: int = 0
    last_chapter_date: Optional[str] = None


# ==================== P3: Planning 模型 ====================

class StoryNodeResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    parent_id: Optional[str] = None
    title: str = ""
    type: str = "scene"
    description: str = ""
    status: str = "draft"
    sort_order: int = 0
    depth: int = 0
    created_at: str = ""
    updated_at: str = ""


class StorylineResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    name: str = ""
    description: str = ""
    color: str = "#3b82f6"
    status: str = "active"
    created_at: str = ""
    updated_at: str = ""


class PlotArcResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    name: str = ""
    type: str = "main"
    description: str = ""
    phases: str = ""
    status: str = "draft"
    progress: int = 0
    total_beats: int = 10
    completed_beats: int = 0
    target_chapters: int = 20
    created_at: str = ""
    updated_at: str = ""


class PlotPointResponse(BaseModel):
    id: str = ""
    user_id: str = ""
    novel_id: str = ""
    storyline_id: Optional[str] = None
    chapter_id: Optional[str] = None
    title: str = ""
    description: str = ""
    type: str = "event"
    status: str = "draft"
    sort_order: int = 0
    created_at: str = ""
    updated_at: str = ""


class ForeshadowResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    title: str = ""
    description: str = ""
    severity: str = "minor"
    status: str = "planted"
    plant_chapter_id: Optional[str] = None
    plant_chapter_title: str = ""
    reveal_chapter_id: Optional[str] = None
    reveal_chapter_title: str = ""
    expected_reveal_after: int = 5
    created_at: str = ""
    updated_at: str = ""


class ForeshadowHealthResponse(BaseModel):
    total: int = 0
    active: int = 0
    revealed: int = 0
    abandoned: int = 0
    stale_count: int = 0
    warnings: List[str] = Field(default_factory=list)


class ForeshadowStatsResponse(BaseModel):
    by_severity: Dict[str, int] = Field(default_factory=dict)
    by_status: Dict[str, int] = Field(default_factory=dict)
    avg_chapters_to_reveal: float = 0
    closure_rate: float = 0


class ChapterPlanResponse(BaseModel):
    novel_id: str = ""
    chapter_number: int = 0
    chapter_title: str = ""
    chapter_outline: str = ""
    key_beats: List[str] = Field(default_factory=list)
    plot_points_to_advance: List[str] = Field(default_factory=list)
    foreshadows_to_plant: List[Dict[str, str]] = Field(default_factory=list)
    foreshadows_to_reveal: List[str] = Field(default_factory=list)
    character_focus: List[str] = Field(default_factory=list)
    tension_target: int = 50
    word_budget: int = 3000
    pacing_note: str = "标准节奏"
    planned_at: str = ""


# ==================== P3: Bible 模型 ====================

class CharacterResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    name: str = ""
    role: str = "supporting"
    age: Optional[int] = None
    gender: str = ""
    appearance: str = ""
    personality: str = ""
    background: str = ""
    motivation: str = ""
    arc_summary: str = ""
    notes: str = ""
    created_at: str = ""
    updated_at: str = ""


class CharacterRelationResponse(BaseModel):
    id: str = ""
    user_id: str = ""
    novel_id: str = ""
    character_a_id: str = ""
    character_b_id: str = ""
    relation_type: str = "neutral"
    description: str = ""
    intensity: int = 5
    history: str = ""
    created_at: str = ""
    updated_at: str = ""


class WorldSettingResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    category: str = "general"
    key: str = ""
    value: str = ""
    description: str = ""
    sort_order: int = 0
    created_at: str = ""
    updated_at: str = ""


class LocationResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    name: str = ""
    type: str = "general"
    description: str = ""
    significance: str = ""
    parent_location_id: Optional[str] = None
    created_at: str = ""
    updated_at: str = ""


class TimelineResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    title: str = ""
    description: str = ""
    event_date: str = ""
    sort_order: int = 0
    significance: str = "minor"
    related_character_ids: str = ""
    related_location_ids: str = ""
    created_at: str = ""
    updated_at: str = ""


class BibleSnapshotResponse(BaseModel):
    novelId: str = ""
    characters: List[Dict[str, Any]] = Field(default_factory=list)
    relations: List[Dict[str, Any]] = Field(default_factory=list)
    worldSettings: List[Dict[str, Any]] = Field(default_factory=list)
    locations: List[Dict[str, Any]] = Field(default_factory=list)
    timelines: List[Dict[str, Any]] = Field(default_factory=list)


# ==================== P3: Knowledge 模型 ====================

class TripleResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    subject: str = ""
    predicate: str = ""
    object: str = ""
    confidence: float = 1.0
    source_chapter_id: Optional[str] = None
    created_at: str = ""
    updated_at: str = ""


class ChapterSummaryResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    chapter_number: int = 0
    chapter_id: Optional[str] = None
    summary: str = ""
    key_events: str = "[]"
    characters_appeared: str = "[]"
    word_count: int = 0
    tension_score: int = 0
    created_at: str = ""
    updated_at: str = ""


class KnowledgeNoteResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    title: str = ""
    content: str = ""
    tags: str = "[]"
    category: str = "general"
    pinned: bool = False
    created_at: str = ""
    updated_at: str = ""


class KnowledgeSearchResponse(BaseModel):
    triples: List[Dict[str, Any]] = Field(default_factory=list)
    summaries: List[Dict[str, Any]] = Field(default_factory=list)
    notes: List[Dict[str, Any]] = Field(default_factory=list)


# ==================== P3: Generation 模型 ====================

class GenerationRunResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    prompt_node_key: str = ""
    input_params: str = "{}"
    status: str = "pending"
    chapter_title: str = ""
    output_text: str = ""
    token_usage: int = 0
    duration_ms: int = 0
    error_message: str = ""
    created_at: str = ""
    updated_at: str = ""


class GenerationPresetResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    name: str = ""
    description: str = ""
    config: str = "{}"
    is_default: bool = False
    created_at: str = ""
    updated_at: str = ""


class GenerationTemplateResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    name: str = ""
    description: str = ""
    system_prompt: str = ""
    user_prompt_template: str = ""
    temperature: float = 0.7
    max_tokens: int = 3000
    created_at: str = ""
    updated_at: str = ""


# ==================== P4: Workflows 模型 ====================

class WorkflowResponse(BaseModel):
    id: str = ""
    user_id: str = ""
    novel_id: str = ""
    name: str = ""
    description: str = ""
    type: str = "custom"
    steps: str = "[]"
    is_active: bool = True
    created_at: str = ""
    updated_at: str = ""


class WorkflowRunResponse(BaseModel):
    id: str = ""
    workflow_id: str = ""
    user_id: str = ""
    novel_id: str = ""
    chapter_id: str = ""
    status: str = "pending"
    step_results: str = "[]"
    error_message: str = ""
    started_at: Optional[str] = None
    completed_at: Optional[str] = None
    created_at: str = ""
    updated_at: str = ""


class GovernanceRuleResponse(BaseModel):
    id: str = ""
    user_id: str = ""
    novel_id: str = ""
    name: str = ""
    description: str = ""
    rule_type: str = "custom"
    config: str = "{}"
    priority: int = 99
    is_active: bool = True
    created_at: str = ""
    updated_at: str = ""


class GovernanceCheckResponse(BaseModel):
    id: str = ""
    rule_id: str = ""
    user_id: str = ""
    novel_id: str = ""
    chapter_id: str = ""
    passed: bool = True
    message: str = ""
    severity: str = "info"
    created_at: str = ""


class ChapterBudgetResponse(BaseModel):
    id: str = ""
    user_id: str = ""
    novel_id: str = ""
    chapter_id: str = ""
    word_budget: int = 3000
    tension_target: int = 50
    beat_count: int = 5
    pacing_note: str = ""
    created_at: str = ""
    updated_at: str = ""


# ==================== P4: Macro Refactor 模型 ====================

class LogicBreakpointResponse(BaseModel):
    event_id: str = ""
    chapter: int = 0
    reason: str = ""
    tags: List[str] = Field(default_factory=list)
    breakpoint_type: str = "OOC"


class RefactorProposalResponse(BaseModel):
    natural_language_suggestion: str = ""
    suggested_mutations: List[Dict[str, str]] = Field(default_factory=list)
    suggested_tags: List[str] = Field(default_factory=list)
    reasoning: str = ""


class ApplyMutationResponse(BaseModel):
    success: bool = True
    updated_event: Dict[str, Any] = Field(default_factory=dict)
    applied_mutations: List[Dict[str, Any]] = Field(default_factory=list)


class DiagnosisResultResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    trigger_reason: str = ""
    trait: str = ""
    conflict_tags: str = "[]"
    breakpoints: str = "[]"
    breakpoint_count: int = 0
    status: str = "completed"
    resolved: int = 0
    resolved_at: Optional[str] = None
    resolved_by: Optional[str] = None
    context_patch: Optional[str] = None
    total_words_at_run: int = 0
    created_at: str = ""


class NarrativeEventResponse(BaseModel):
    id: str = ""
    event_id: str = ""
    user_id: str = ""
    novel_id: str = ""
    chapter_number: int = 0
    event_summary: str = ""
    tags: str = "[]"
    mutations: str = "[]"
    created_at: str = ""
    updated_at: str = ""


# ==================== P4: Voice 模型 ====================

class VoiceSampleResponse(BaseModel):
    id: str = ""
    user_id: str = ""
    novel_id: str = ""
    title: str = ""
    content: str = ""
    source_type: str = "manual"
    author: str = ""
    tags: str = "[]"
    created_at: str = ""
    updated_at: str = ""


class VoiceFingerprintResponse(BaseModel):
    id: str = ""
    user_id: str = ""
    novel_id: str = ""
    metrics: str = "{}"
    baseline_style: str = ""
    sample_count: int = 0
    generated_at: str = ""
    created_at: str = ""


class StyleScoreResponse(BaseModel):
    id: str = ""
    user_id: str = ""
    novel_id: str = ""
    chapter_id: str = ""
    chapter_metrics: str = "{}"
    baseline_metrics: str = "{}"
    drift_score: float = 0.0
    drift_details: str = "{}"
    is_anomaly: bool = False
    created_at: str = ""


class DriftReportResponse(BaseModel):
    novel_id: str = ""
    total_chapters_scored: int = 0
    avg_drift: float = 0.0
    anomaly_count: int = 0
    anomalies: List[Dict[str, Any]] = Field(default_factory=list)
    summary: str = ""


# ==================== P4: Sandbox 模型 ====================

class DialogueEntryResponse(BaseModel):
    id: str = ""
    user_id: str = ""
    novel_id: str = ""
    character_ids: str = "[]"
    scene_context: str = ""
    style_guide: str = ""
    dialogue: str = ""
    token_usage: int = 0
    created_at: str = ""


class CharacterAnchorResponse(BaseModel):
    character_id: str = ""
    character_name: str = ""
    personality: str = ""
    voice_anchors: Dict[str, Any] = Field(default_factory=dict)


class DialogueWhitelistEntry(BaseModel):
    event_id: str = ""
    chapter_number: int = 0
    summary: str = ""
    speaker: str = ""
    tags: List[str] = Field(default_factory=list)


# ==================== P4: Analyst 模型 ====================

class LedgerEntryResponse(BaseModel):
    id: str = ""
    user_id: str = ""
    novel_id: str = ""
    chapter: int = 0
    content: str = ""
    type: str = "foreshadow"
    status: str = "planted"
    resolve_chapter: Optional[int] = None
    resolve_note: str = ""
    notes: str = ""
    created_at: str = ""
    updated_at: str = ""


class AnalystStyleScoreResponse(BaseModel):
    id: str = ""
    user_id: str = ""
    novel_id: str = ""
    chapter_id: str = ""
    scores: str = "{}"
    overall_score: float = 0.0
    is_anomaly: bool = False
    created_at: str = ""


class NarrativeStateResponse(BaseModel):
    novel_id: str = ""
    chapter_number: int = 0
    total_events: int = 0
    active_foreshadows: int = 0
    character_count: int = 0
    event_tags: List[str] = Field(default_factory=list)
    foreshadow_statuses: Dict[str, Dict[str, Any]] = Field(default_factory=dict)
    llm_summary: str = ""


# ==================== P4: Structure 模型 ====================

class TreeNodeResponse(BaseModel):
    id: str = ""
    parent_id: Optional[str] = None
    node_type: str = "scene"
    title: str = ""
    description: Optional[str] = None
    sort_order: int = 0
    chapter_number: Optional[int] = None
    status: Optional[str] = None
    children: List[Dict[str, Any]] = Field(default_factory=list)


class StructureTreeResponse(BaseModel):
    nodes: List[Dict[str, Any]] = Field(default_factory=list)


class StructureNodeResponse(BaseModel):
    id: str = ""
    user_id: str = ""
    novel_id: str = ""
    parent_id: Optional[str] = None
    node_type: str = "scene"
    title: str = ""
    description: str = ""
    sort_order: int = 0
    chapter_number: Optional[int] = None
    status: str = "draft"
    created_at: str = ""
    updated_at: str = ""


# ==================== P5: Chapters 模型 ====================

class ChapterResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    number: int = 0
    title: str = ""
    raw_text: str = ""
    word_count: int = 0
    status: str = "draft"
    summary: str = ""
    hint: str = ""
    created_at: str = ""
    updated_at: str = ""


class ChapterDraftResponse(BaseModel):
    id: str = ""
    chapter_id: str = ""
    content: str = ""
    version_label: str = ""
    created_at: str = ""


class MicroBeatResponse(BaseModel):
    chapter_id: str = ""
    beats: List[Dict[str, Any]] = Field(default_factory=list)
    updated_at: str = ""


class ChapterStructureResponse(BaseModel):
    chapter_id: str = ""
    chapter_number: int = 0
    title: str = ""
    word_count: int = 0
    micro_beats_count: int = 0
    beats: List[Dict[str, Any]] = Field(default_factory=list)


class AiReviewResponse(BaseModel):
    chapter_id: str = ""
    chapter_number: int = 0
    scores: Dict[str, Any] = Field(default_factory=dict)
    reviewed_at: str = ""


# ==================== P5: Checkpoint 模型 ====================

class CheckpointResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    name: str = ""
    description: str = ""
    snapshot_type: str = "manual"
    snapshot_count: int = 0
    created_at: str = ""
    updated_at: str = ""


class SnapshotResponse(BaseModel):
    id: str = ""
    checkpoint_id: str = ""
    novel_id: str = ""
    type: str = "manual"
    data: Dict[str, Any] = Field(default_factory=dict)
    created_at: str = ""


class CheckpointRestoreResponse(BaseModel):
    success: bool = False
    checkpoint_id: str = ""
    snapshot_id: str = ""
    snapshot_data: Dict[str, Any] = Field(default_factory=dict)
    restored_at: str = ""
    message: str = ""


class SnapshotDiffResponse(BaseModel):
    from_snapshot_id: str = ""
    to_snapshot_id: str = ""
    from_created_at: str = ""
    to_created_at: str = ""
    diff: Dict[str, Any] = Field(default_factory=dict)


# ==================== P5: Anti-AI 模型 ====================

class AntiAiRuleResponse(BaseModel):
    id: str = ""
    novel_id: Optional[str] = None
    user_id: str = ""
    pattern: str = ""
    severity: str = "low"
    category: str = "cliche"
    description: str = ""
    replacement_hint: str = ""
    is_active: bool = True
    created_at: str = ""
    updated_at: str = ""


class AntiAiWhitelistResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    pattern: str = ""
    reason: str = ""
    scope: str = "global"
    scope_value: str = ""
    created_at: str = ""


class AntiAiScanResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    chapter_number: int = 0
    rule_id: str = ""
    matched_text: str = ""
    position: int = 0
    severity: str = "low"
    category: str = ""
    description: str = ""
    replacement_hint: str = ""
    handled: int = 0
    created_at: str = ""


class AntiAiScanResultResponse(BaseModel):
    novel_id: str = ""
    chapter_number: int = 0
    total_matches: int = 0
    by_severity: Dict[str, int] = Field(default_factory=dict)
    results: List[Dict[str, Any]] = Field(default_factory=list)


class AntiAiStatisticsResponse(BaseModel):
    novel_id: str = ""
    total_scans: int = 0
    by_severity: Dict[str, int] = Field(default_factory=dict)
    by_handled: Dict[str, int] = Field(default_factory=dict)
    by_chapter: Dict[int, Dict[str, int]] = Field(default_factory=dict)


# ==================== P5: Props 模型 ====================

class PropResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    name: str = ""
    description: str = ""
    prop_type: str = "item"
    status: str = "available"
    owner_character_id: Optional[str] = None
    location_id: Optional[str] = None
    chapter_introduced: Optional[int] = None
    properties: str = "{}"
    created_at: str = ""
    updated_at: str = ""


class PropEventResponse(BaseModel):
    id: str = ""
    prop_id: str = ""
    event_type: str = "acquired"
    chapter_number: int = 0
    description: str = ""
    from_character_id: Optional[str] = None
    to_character_id: Optional[str] = None
    from_location_id: Optional[str] = None
    to_location_id: Optional[str] = None
    created_at: str = ""


class PropTimelineResponse(BaseModel):
    prop_id: str = ""
    prop_name: str = ""
    current_status: str = ""
    total_events: int = 0
    timeline: List[Dict[str, Any]] = Field(default_factory=list)


# ==================== P5: Reader 模型 ====================

class ReaderFeedbackResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    chapter_number: int = 0
    persona: str = "hardcore"
    suspense_retention: float = 50
    thrill_score: float = 50
    churn_risk: float = 30
    emotional_resonance: float = 50
    one_line_verdict: str = ""
    highlights: List[str] = Field(default_factory=list)
    pain_points: List[str] = Field(default_factory=list)
    suggestions: List[str] = Field(default_factory=list)
    overall_readability: float = 50
    chapter_hook_strength: str = "medium"
    pacing_verdict: str = ""
    created_at: str = ""


# ==================== P5: Chronicles 模型 ====================

class ChronicleEventResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    chapter_number: int = 0
    event_type: str = "plot"
    helix: str = "A"
    title: str = ""
    description: str = ""
    importance: int = 3
    character_ids: List[str] = Field(default_factory=list)
    location_ids: List[str] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)
    sort_order: int = 0
    created_at: str = ""
    updated_at: str = ""


class ChronicleTimelineResponse(BaseModel):
    novel_id: str = ""
    helix_a: Dict[str, Any] = Field(default_factory=dict)
    helix_b: Dict[str, Any] = Field(default_factory=dict)


class ChronicleSnapshotResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    label: str = ""
    description: str = ""
    chapter_number: int = 0
    event_count: int = 0
    created_at: str = ""


# ==================== P5: Codex 模型 ====================

class CodexEntryResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    entry_type: str = "concept"
    title: str = ""
    content: str = ""
    tags: List[str] = Field(default_factory=list)
    sort_order: int = 0
    created_at: str = ""
    updated_at: str = ""


class CodexCategoryResponse(BaseModel):
    type: str = ""
    label: str = ""
    count: int = 0


# ==================== P5: Confluence 模型 ====================

class ConfluencePointResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    title: str = ""
    description: str = ""
    storylines: List[str] = Field(default_factory=list)
    planned_chapter: int = 0
    actual_chapter: Optional[int] = None
    status: str = "planned"
    resolution_note: str = ""
    created_at: str = ""
    updated_at: str = ""


# ==================== P5: Snapshot 模型 ====================

class UnifiedSnapshotResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    branch_name: str = "main"
    label: str = ""
    story_state: Dict[str, Any] = Field(default_factory=dict)
    character_masks: Dict[str, Any] = Field(default_factory=dict)
    emotion_ledger: Dict[str, Any] = Field(default_factory=dict)
    foreshadow_state: Dict[str, Any] = Field(default_factory=dict)
    bible_state: Dict[str, Any] = Field(default_factory=dict)
    created_at: str = ""


class SnapshotRollbackResponse(BaseModel):
    success: bool = False
    snapshot_id: str = ""
    novel_id: str = ""
    branch_name: str = "main"
    story_state: Dict[str, Any] = Field(default_factory=dict)
    character_masks: Dict[str, Any] = Field(default_factory=dict)
    emotion_ledger: Dict[str, Any] = Field(default_factory=dict)
    foreshadow_state: Dict[str, Any] = Field(default_factory=dict)
    bible_state: Dict[str, Any] = Field(default_factory=dict)
    rolled_back_at: str = ""
    message: str = ""


# ==================== P5: Chapter Element 模型 ====================

class ChapterElementResponse(BaseModel):
    id: str = ""
    novel_id: str = ""
    user_id: str = ""
    chapter_number: int = 0
    element_type: str = "character"
    element_id: str = ""
    element_name: str = ""
    role_in_chapter: str = ""
    notes: str = ""
    created_at: str = ""
    updated_at: str = ""


# ==================== P5: Taxonomy 模型 ====================

class TaxonomyBundleResponse(BaseModel):
    id: str = ""
    name: str = ""
    subgenres: List[Dict[str, Any]] = Field(default_factory=list)


class TaxonomyBundleListResponse(BaseModel):
    total: int = 0
    bundles: List[Dict[str, Any]] = Field(default_factory=list)


class OpeningProfileResponse(BaseModel):
    id: str = ""
    name: str = ""
    description: str = ""
    template: str = ""


class OpeningProfileListResponse(BaseModel):
    total: int = 0
    profiles: List[Dict[str, Any]] = Field(default_factory=list)


# ==================== P5: Workbench 模型 ====================

class WorkbenchContextResponse(BaseModel):
    novel_id: str = ""
    user_id: str = ""
    generated_at: str = ""
    overview: Dict[str, Any] = Field(default_factory=dict)
    active_tasks: Dict[str, Any] = Field(default_factory=dict)
    recent_activity: List[Dict[str, Any]] = Field(default_factory=list)
    quick_actions: List[Dict[str, Any]] = Field(default_factory=list)
    metrics: Dict[str, Any] = Field(default_factory=dict)
    ai_suggestions: List[Dict[str, Any]] = Field(default_factory=list)


# ==================== 通用模型 ====================

class HealthResponse(BaseModel):
    """健康检查响应"""
    status: str = "ok"
    service: str = "cdzl-engine"
    version: str = "1.0.0"
