"""
Narrative Analysis Router
POST /api/v1/engine/narrative/analyze-pacing
POST /api/v1/engine/narrative/analyze-tension
POST /api/v1/engine/narrative/extract-beats
POST /api/v1/engine/narrative/analyze-style
POST /api/v1/engine/narrative/detect-emotion
GET  /api/v1/engine/narrative/health
"""
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    PacingRequest,
    PacingResponse,
    TensionRequest,
    TensionResponse,
    BeatExtractionRequest,
    BeatExtractionResponse,
    StyleAnalysisRequest,
    StyleAnalysisResponse,
    EmotionDetectionRequest,
    EmotionDetectionResponse,
    HealthResponse,
)
from services.narrative_service import narrative_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/narrative", tags=["Narrative"])


@router.post("/analyze-pacing", response_model=PacingResponse)
async def analyze_pacing(request: PacingRequest):
    """Analyze pacing of chapter text."""
    try:
        result = await narrative_service.analyze_pacing(
            chapter_text=request.chapter_text,
            model=request.model,
        )
        return PacingResponse(**result)
    except RuntimeError as e:
        logger.error(f"Pacing analysis failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in pacing analysis: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/analyze-tension", response_model=TensionResponse)
async def analyze_tension(request: TensionRequest):
    """Generate tension curve data for a chapter."""
    try:
        result = await narrative_service.analyze_tension(
            chapter_text=request.chapter_text,
            chapter_number=request.chapter_number,
            model=request.model,
        )
        return TensionResponse(**result)
    except RuntimeError as e:
        logger.error(f"Tension analysis failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in tension analysis: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/extract-beats", response_model=BeatExtractionResponse)
async def extract_beats(request: BeatExtractionRequest):
    """Extract narrative beats from text."""
    try:
        result = await narrative_service.extract_beats(
            chapter_text=request.chapter_text,
            model=request.model,
        )
        return BeatExtractionResponse(**result)
    except RuntimeError as e:
        logger.error(f"Beat extraction failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in beat extraction: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/analyze-style", response_model=StyleAnalysisResponse)
async def analyze_style(request: StyleAnalysisRequest):
    """Analyze writing style consistency."""
    try:
        result = await narrative_service.analyze_style(
            chapter_text=request.chapter_text,
            style_reference=request.style_reference,
            model=request.model,
        )
        return StyleAnalysisResponse(**result)
    except RuntimeError as e:
        logger.error(f"Style analysis failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in style analysis: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/detect-emotion", response_model=EmotionDetectionResponse)
async def detect_emotion(request: EmotionDetectionRequest):
    """Detect emotional tone of text."""
    try:
        result = await narrative_service.detect_emotion(
            chapter_text=request.chapter_text,
            model=request.model,
        )
        return EmotionDetectionResponse(**result)
    except RuntimeError as e:
        logger.error(f"Emotion detection failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in emotion detection: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health():
    """Narrative service health check."""
    return HealthResponse()
