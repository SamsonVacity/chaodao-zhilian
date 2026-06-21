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


# ==================== 通用模型 ====================

class HealthResponse(BaseModel):
    """健康检查响应"""
    status: str = "ok"
    service: str = "cdzl-engine"
    version: str = "1.0.0"
