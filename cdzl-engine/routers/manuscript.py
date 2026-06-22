"""
Manuscript Router
POST /api/v1/engine/manuscript/extract-entities
POST /api/v1/engine/manuscript/build-index
POST /api/v1/engine/manuscript/search-index
GET  /api/v1/engine/manuscript/health
"""
import logging

from fastapi import APIRouter, HTTPException

from models.schemas import (
    EntityExtractionRequest,
    EntityExtractionResponse,
    BuildIndexRequest,
    BuildIndexResponse,
    SearchIndexRequest,
    SearchIndexResponse,
    HealthResponse,
)
from services.manuscript_service import manuscript_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine/manuscript", tags=["Manuscript"])


@router.post("/extract-entities", response_model=EntityExtractionResponse)
async def extract_entities(request: EntityExtractionRequest):
    """Extract character/location/prop mentions from text."""
    try:
        result = await manuscript_service.extract_entities(
            text=request.text,
            use_llm=request.use_llm,
            model=request.model,
        )
        return EntityExtractionResponse(**result)
    except RuntimeError as e:
        logger.error(f"Entity extraction failed: {e}")
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error in entity extraction: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/build-index", response_model=BuildIndexResponse)
async def build_index(request: BuildIndexRequest):
    """Build searchable index from entity extractions."""
    try:
        result = await manuscript_service.build_index(
            entities=request.entities,
            text=request.text,
            index_name=request.index_name,
        )
        return BuildIndexResponse(**result)
    except Exception as e:
        logger.error(f"Index building failed: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.post("/search-index", response_model=SearchIndexResponse)
async def search_index(request: SearchIndexRequest):
    """Search the manuscript index."""
    try:
        result = await manuscript_service.search_index(
            query=request.query,
            index=request.index,
            top_k=request.top_k,
        )
        return SearchIndexResponse(**result)
    except Exception as e:
        logger.error(f"Index search failed: {e}")
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health():
    """Manuscript service health check."""
    return HealthResponse()
