"""Macro Refactor API endpoints."""

import logging
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, Body
from application.audit.services.macro_refactor_scanner import MacroRefactorScanner
from application.audit.services.macro_refactor_proposal_service import (
    MacroRefactorProposalError,
    MacroRefactorProposalService,
)
from application.audit.services.mutation_applier import MutationApplier
from application.audit.services.macro_diagnosis_service import MacroDiagnosisService
from application.audit.dtos.macro_refactor_dto import (
    LogicBreakpoint,
    RefactorProposalRequest,
    RefactorProposal,
    ApplyMutationRequest,
    ApplyMutationResponse
)
from interfaces.api.dependencies import (
    get_macro_refactor_scanner,
    get_macro_refactor_proposal_service,
    get_mutation_applier,
    get_macro_diagnosis_service    get_current_user,
    verify_novel_ownership,    get_current_user,
    verify_novel_ownership,


)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/novels", tags=["macro-refactor"])


@router.get("/{novel_id}/macro-refactor/breakpoints", response_model=List[LogicBreakpoint])
async def scan_breakpoints(
    novel_id: str,
        user: dict = Depends(get_current_user),
    trait: str = Query(..., description="Target character trait (e.g., '冷酷')"),
    conflict_tags: Optional[str] = Query(None, description="Custom conflict tags (comma-separated)"),
    scanner: MacroRefactorScanner = Depends(get_macro_refactor_scanner)
) -> List[LogicBreakpoint]:
    await verify_novel_ownership(novel_id, user)
    try:
        # Parse conflict_tags if provided
        parsed_conflict_tags = None
        if conflict_tags:
            parsed_conflict_tags = [tag.strip() for tag in conflict_tags.split(",") if tag.strip()]

        # Scan for breakpoints
        breakpoints = scanner.scan_breakpoints(
            novel_id=novel_id,
            trait=trait,
            conflict_tags=parsed_conflict_tags
        )

        logger.info(f"Scanned novel {novel_id} for trait '{trait}', found {len(breakpoints)} breakpoints")
        return breakpoints

    except Exception as e:
        logger.error(f"Error scanning breakpoints: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")


@router.post("/{novel_id}/macro-refactor/proposals", response_model=RefactorProposal)
async def generate_proposal(
    novel_id: str,
        user: dict = Depends(get_current_user),
    request: RefactorProposalRequest = Body(...),
    proposal_service: MacroRefactorProposalService = Depends(get_macro_refactor_proposal_service)
) -> RefactorProposal:
    await verify_novel_ownership(novel_id, user)
    try:
        # Generate proposal using LLM
        proposal = await proposal_service.generate_proposal(request)

        logger.info(
            f"Generated proposal for novel {novel_id}, event {request.event_id}: "
            f"{len(proposal.suggested_mutations)} mutations"
        )
        return proposal

    except MacroRefactorProposalError as e:
        logger.error(f"Error generating proposal: {e}", exc_info=True)
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        logger.error(f"Error generating proposal: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")


@router.post("/{novel_id}/macro-refactor/apply", response_model=ApplyMutationResponse)
async def apply_mutations(
    novel_id: str,
        user: dict = Depends(get_current_user),
    request: ApplyMutationRequest = Body(...),
    mutation_applier: MutationApplier = Depends(get_mutation_applier)
) -> ApplyMutationResponse:
    await verify_novel_ownership(novel_id, user)
    try:
        # Apply mutations
        result = mutation_applier.apply_mutations(
            novel_id=novel_id,
            event_id=request.event_id,
            mutations=request.mutations,
            reason=request.reason
        )

        logger.info(
            f"Applied {len(result['applied_mutations'])} mutations to event {request.event_id} "
            f"in novel {novel_id}"
        )

        return ApplyMutationResponse(
            success=result["success"],
            updated_event=result["updated_event"],
            applied_mutations=result["applied_mutations"]
        )

    except ValueError as e:
        logger.warning(f"Event not found: {e}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error applying mutations: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")


# ========== 宏观诊断结果 API ==========

@router.get("/{novel_id}/macro-refactor/diagnosis/latest")
async def get_latest_diagnosis(
    novel_id: str,
        user: dict = Depends(get_current_user),
    diagnosis_service: MacroDiagnosisService = Depends(get_macro_diagnosis_service)
) -> Optional[Dict[str, Any]]:
    await verify_novel_ownership(novel_id, user)
    try:
        result = diagnosis_service.get_latest_result(novel_id)
        return result
    except Exception as e:
        logger.error(f"Error getting latest diagnosis for novel {novel_id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")


@router.get("/{novel_id}/macro-refactor/diagnosis/history")
async def list_diagnosis_history(
    novel_id: str,
        user: dict = Depends(get_current_user),
    limit: int = Query(10, ge=1, le=50, description="Maximum number of results"),
    diagnosis_service: MacroDiagnosisService = Depends(get_macro_diagnosis_service)
) -> List[Dict[str, Any]]:
    await verify_novel_ownership(novel_id, user)
    try:
        results = diagnosis_service.list_results(novel_id, limit)
        return results
    except Exception as e:
        logger.error(f"Error listing diagnosis history for novel {novel_id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")


@router.post("/{novel_id}/macro-refactor/diagnosis/run")
async def run_manual_diagnosis(
    novel_id: str,
        user: dict = Depends(get_current_user),
    traits: Optional[str] = Query(None, description="Comma-separated traits to scan (optional, defaults to built-in)"),
    diagnosis_service: MacroDiagnosisService = Depends(get_macro_diagnosis_service)
) -> Dict[str, Any]:
    await verify_novel_ownership(novel_id, user)
    try:
        # 解析 traits 参数
        scan_traits = None
        if traits:
            scan_traits = [t.strip() for t in traits.split(",") if t.strip()]

        result = diagnosis_service.run_full_diagnosis(
            novel_id=novel_id,
            trigger_reason="手动触发",
            traits=scan_traits
        )

        return result.to_dict()
    except Exception as e:
        logger.error(f"Error running manual diagnosis for novel {novel_id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")


@router.post("/{novel_id}/macro-refactor/diagnosis/{diagnosis_id}/resolve")
async def mark_diagnosis_resolved(
    novel_id: str,
        user: dict = Depends(get_current_user),
    diagnosis_id: str,
    diagnosis_service: MacroDiagnosisService = Depends(get_macro_diagnosis_service)
) -> Dict[str, Any]:
    await verify_novel_ownership(novel_id, user)
    try:
        success = diagnosis_service.mark_resolved(novel_id, diagnosis_id, resolved_by="manual")
        
        if success:
            return {"success": True, "message": "诊断结果已标记为已解决，不会再注入提示词"}
        else:
            return {"success": False, "message": "标记失败，请检查诊断结果 ID"}
            
    except Exception as e:
        logger.error(f"Error marking diagnosis as resolved: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")

