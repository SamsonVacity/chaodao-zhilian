"""
Guardrails Router — 质量护栏 API

Endpoints:
- POST /guardrails/check         — Run all guardrails, return weighted score
- POST /guardrails/check/single  — Run a single named guardrail
- GET  /guardrails/health        — Health check
- GET  /guardrails/list          — List available guardrails
"""

from __future__ import annotations

import logging
from typing import Optional

from fastapi import APIRouter, HTTPException

from models.schemas import (
    GuardrailRequest,
    GuardrailSingleRequest,
    QualityReportResponse,
    GuardrailResultResponse,
    GuardrailListResponse,
)
from guardrails.base import create_default_quality_guardrail

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/engine/guardrails", tags=["Guardrails"])

# Global guardrail orchestrator instance
_quality_guardrail = create_default_quality_guardrail()


# ========== Health ==========

@router.get("/health")
async def health():
    return {"status": "ok", "service": "guardrails"}


# ========== List Guardrails ==========

@router.get("/list", response_model=GuardrailListResponse)
async def list_guardrails():
    """List all available guardrails with their weights."""
    items = []
    for name in _quality_guardrail.names:
        gr = _quality_guardrail.get(name)
        if gr:
            items.append({
                "name": gr.name,
                "weight": gr.weight,
                "weight_percent": f"{gr.weight * 100:.0f}%",
            })

    total_weight = sum(item["weight"] for item in items)
    return GuardrailListResponse(
        guardrails=items,
        total=len(items),
        total_weight=round(total_weight, 2),
    )


# ========== Run All Guardrails ==========

@router.post("/check", response_model=QualityReportResponse)
async def check_all(request: GuardrailRequest):
    """Run all quality guardrails on chapter content.

    Returns a weighted composite score with per-guardrail breakdown.
    """
    try:
        context = request.context or {}

        # Add chapter metadata to context
        if request.chapter_number is not None:
            context["chapter_number"] = request.chapter_number
        if request.total_chapters is not None:
            context["total_chapters"] = request.total_chapters

        report = await _quality_guardrail.run_all(
            text=request.text,
            context=context if context else None,
        )

        return QualityReportResponse(
            overall_score=report.overall_score,
            grade=report.grade,
            passed=report.passed,
            total_issues=report.total_issues,
            total_suggestions=report.total_suggestions,
            results=[
                GuardrailResultResponse(**r.to_dict())
                for r in report.results
            ],
        )

    except Exception as e:
        logger.error(f"Guardrail check failed: {e}")
        raise HTTPException(status_code=500, detail=f"护栏检查失败: {str(e)}")


# ========== Run Single Guardrail ==========

@router.post("/check/single", response_model=GuardrailResultResponse)
async def check_single(request: GuardrailSingleRequest):
    """Run a single named guardrail on chapter content."""
    try:
        guardrail = _quality_guardrail.get(request.guardrail_name)
        if guardrail is None:
            available = ", ".join(_quality_guardrail.names)
            raise HTTPException(
                status_code=404,
                detail=f"未知护栏 '{request.guardrail_name}'。可用护栏: {available}",
            )

        context = request.context or {}
        result = await guardrail.check(text=request.text, context=context if context else None)

        return GuardrailResultResponse(**result.to_dict())

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Single guardrail check failed: {e}")
        raise HTTPException(status_code=500, detail=f"护栏检查失败: {str(e)}")
