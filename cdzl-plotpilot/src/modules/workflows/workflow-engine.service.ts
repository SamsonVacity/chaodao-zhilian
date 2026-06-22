import { Injectable, Logger } from '@nestjs/common';
import { Workflow } from './entities/workflow.entity';
import { WorkflowRun } from './entities/workflow-run.entity';

const ENGINE_BASE = 'http://127.0.0.1:18006/api/v1/engine';

/**
 * Workflow step execution engine.
 * Executes workflow steps sequentially and collects results.
 * Each step delegates to the appropriate Python engine endpoint.
 */
@Injectable()
export class WorkflowEngineService {
  private readonly logger = new Logger(WorkflowEngineService.name);

  /**
   * Execute all steps of a workflow sequentially.
   * Steps that fail are recorded but execution continues
   * unless the workflow config specifies stopOnError.
   */
  async executeSteps(
    workflow: Workflow,
    run: WorkflowRun,
    context: any,
  ): Promise<{ stepResults: any[]; outputs: any }> {
    const steps = workflow.steps || [];
    const stepResults: any[] = [];
    const outputs: any = {};

    const stopOnError = workflow.config?.stopOnError || false;

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];

      try {
        this.logger.log(
          `Executing step ${i + 1}/${steps.length}: ${step.name} (${step.label})`,
        );

        const result = await this.executeStep(step, run, context);

        stepResults.push({
          stepIndex: i,
          stepName: step.name,
          stepLabel: step.label,
          status: 'completed',
          result,
          executedAt: new Date().toISOString(),
        });

        // Merge outputs
        if (result && typeof result === 'object') {
          Object.assign(outputs, { [step.name]: result });
        }
      } catch (err: any) {
        this.logger.error(
          `Step ${step.name} failed: ${err.message}`,
        );

        stepResults.push({
          stepIndex: i,
          stepName: step.name,
          stepLabel: step.label,
          status: 'failed',
          error: err.message,
          executedAt: new Date().toISOString(),
        });

        if (stopOnError) {
          throw new Error(
            `Workflow stopped at step "${step.label}" (${step.name}): ${err.message}`,
          );
        }
      }
    }

    return { stepResults, outputs };
  }

  /**
   * Execute a single workflow step.
   * Routes to the appropriate handler based on step name.
   */
  private async executeStep(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    switch (step.name) {
      case 'beat_extraction':
        return this.stepBeatExtraction(step, run, context);

      case 'character_state_update':
        return this.stepCharacterStateUpdate(step, run, context);

      case 'character_arc_review':
        return this.stepCharacterArcReview(step, run, context);

      case 'style_check':
        return this.stepStyleCheck(step, run, context);

      case 'style_drift_detection':
        return this.stepStyleDriftDetection(step, run, context);

      case 'continuity_validation':
        return this.stepContinuityValidation(step, run, context);

      case 'global_continuity':
        return this.stepGlobalContinuity(step, run, context);

      case 'quality_review':
        return this.stepQualityReview(step, run, context);

      case 'foreshadow_closure':
        return this.stepForeshadowClosure(step, run, context);

      case 'tension_analysis':
        return this.stepTensionAnalysis(step, run, context);

      case 'pacing_review':
        return this.stepPacingReview(step, run, context);

      case 'character_consistency':
        return this.stepCharacterConsistency(step, run, context);

      case 'plot_coherence':
        return this.stepPlotCoherence(step, run, context);

      default:
        return this.stepCustom(step, run, context);
    }
  }

  // ==================== Engine HTTP helper ====================

  private async enginePost(endpoint: string, body: any): Promise<any> {
    const url = `${ENGINE_BASE}${endpoint}`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Engine responded ${response.status}: ${errorText}`);
      }
      return response.json();
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  /**
   * Build a standard request body from step config + run context.
   */
  private buildBody(step: any, run: WorkflowRun, context: any, extras?: any): any {
    return {
      novelId: run.novelId,
      chapterId: run.chapterId,
      ...(step.config || {}),
      ...(extras || {}),
    };
  }

  // ==================== Step Implementations ====================

  // 1. beat_extraction → narrative/extract-beats
  private async stepBeatExtraction(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    return this.enginePost(
      '/narrative/extract-beats',
      this.buildBody(step, run, context),
    );
  }

  // 2. style_check → narrative/analyze-style
  private async stepStyleCheck(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    return this.enginePost(
      '/narrative/analyze-style',
      this.buildBody(step, run, context),
    );
  }

  // 3. style_drift_detection → narrative/analyze-style
  private async stepStyleDriftDetection(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    return this.enginePost(
      '/narrative/analyze-style',
      this.buildBody(step, run, context, { checkDrift: true }),
    );
  }

  // 4. continuity_validation → governance/check-continuity
  private async stepContinuityValidation(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    return this.enginePost(
      '/governance/check-continuity',
      this.buildBody(step, run, context),
    );
  }

  // 5. global_continuity → governance/check-continuity
  private async stepGlobalContinuity(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    return this.enginePost(
      '/governance/check-continuity',
      this.buildBody(step, run, context, { scope: 'global' }),
    );
  }

  // 6. quality_review → governance/check-quality
  private async stepQualityReview(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    return this.enginePost(
      '/governance/check-quality',
      this.buildBody(step, run, context),
    );
  }

  // 7. tension_analysis → narrative/analyze-tension
  private async stepTensionAnalysis(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    return this.enginePost(
      '/narrative/analyze-tension',
      this.buildBody(step, run, context),
    );
  }

  // 8. pacing_review → narrative/analyze-pacing
  private async stepPacingReview(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    return this.enginePost(
      '/narrative/analyze-pacing',
      this.buildBody(step, run, context),
    );
  }

  // 9. character_arc_review → character/review-arc
  private async stepCharacterArcReview(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    return this.enginePost(
      '/character/review-arc',
      this.buildBody(step, run, context),
    );
  }

  // 10. character_consistency → character/check-consistency
  private async stepCharacterConsistency(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    return this.enginePost(
      '/character/check-consistency',
      this.buildBody(step, run, context),
    );
  }

  // 11. character_state_update → character/update-state
  private async stepCharacterStateUpdate(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    return this.enginePost(
      '/character/update-state',
      this.buildBody(step, run, context),
    );
  }

  // 12. foreshadow_closure → plot/check-foreshadow-closure
  private async stepForeshadowClosure(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    return this.enginePost(
      '/plot/check-foreshadow-closure',
      this.buildBody(step, run, context),
    );
  }

  // 13. plot_coherence → plot/check-coherence
  private async stepPlotCoherence(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    return this.enginePost(
      '/plot/check-coherence',
      this.buildBody(step, run, context),
    );
  }

  // Fallback: custom step
  private async stepCustom(
    step: any,
    run: WorkflowRun,
    context: any,
  ): Promise<any> {
    this.logger.warn(`Executing custom/unknown step: ${step.name}`);
    return {
      message: `Custom step "${step.label || step.name}" executed`,
      novelId: run.novelId,
      chapterId: run.chapterId,
      stepConfig: step.config || {},
      timestamp: new Date().toISOString(),
    };
  }
}
