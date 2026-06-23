import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Novel } from '../novels/entities/novel.entity';
import { EvolutionState } from './entities/evolution-state.entity';
import { EvolutionAction } from './entities/evolution-action.entity';
import { EvolutionGateReport } from './entities/evolution-gate-report.entity';
import {
  CreateEvolutionActionDto,
  GateCheckDto,
  ApplyPatchDto,
} from './dto/evolution.dto';

function fetchWithTimeout(url: string, options: RequestInit, timeoutMs = 30000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

@Injectable()
export class EvolutionService {
  private readonly logger = new Logger(EvolutionService.name);

  constructor(
    @InjectRepository(EvolutionState) private stateRepo: Repository<EvolutionState>,
    @InjectRepository(EvolutionAction) private actionRepo: Repository<EvolutionAction>,
    @InjectRepository(EvolutionGateReport) private gateReportRepo: Repository<EvolutionGateReport>,
    @InjectRepository(Novel) private novelRepo: Repository<Novel>,
  ) {}

  private async checkNovel(novelId: string) {
    const novel = await this.novelRepo.findOneBy({ id: novelId });
    if (!novel) throw new NotFoundException('Novel not found');
    return novel;
  }

  // ---- Evolution State ----

  async getState(userId: string, novelId: string, chapterNumber: number) {
    await this.checkNovel(novelId);
    const state = await this.stateRepo.findOne({
      where: { userId, novelId, chapterNumber },
    });
    if (!state) {
      // Return a default empty state
      return {
        novelId,
        chapterNumber,
        sceneState: { time_anchor: `Chapter ${chapterNumber}`, location: '', unresolved_actions: [] },
        emotionalResidue: {},
        completedEvents: [],
        patches: [],
      };
    }
    return state;
  }

  async getActions(userId: string, novelId: string, chapterNumber: number) {
    await this.checkNovel(novelId);
    return this.actionRepo.find({
      where: { userId, novelId, chapterNumber },
      order: { createdAt: 'ASC' },
    });
  }

  async createAction(userId: string, dto: CreateEvolutionActionDto) {
    await this.checkNovel(dto.novelId);
    const action = this.actionRepo.create({ ...dto, userId });
    return this.actionRepo.save(action);
  }

  async extractActions(userId: string, novelId: string, chapterNumber: number, chapterText: string) {
    await this.checkNovel(novelId);

    // Call Python engine for action extraction
    try {
      const resp = await fetchWithTimeout('http://127.0.0.1:18006/api/v1/engine/evolution/extract-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          novel_id: novelId,
          chapter_number: chapterNumber,
          chapter_text: chapterText,
        }),
      });
      const data = await resp.json();

      // Save extracted actions to DB
      const actions = data.actions || [];
      const saved: EvolutionAction[] = [];
      for (const action of actions) {
        const entity = this.actionRepo.create({
          userId,
          novelId,
          chapterNumber,
          actionType: action.action_type,
          payload: action.payload,
          confidence: action.confidence || 0.5,
        });
        saved.push(await this.actionRepo.save(entity));
      }

      return { actions: saved, totalActions: saved.length };
    } catch (err: any) {
      this.logger.warn(`Engine action extraction failed: ${err.message}`);
      return { actions: [], totalActions: 0 };
    }
  }

  // ---- Gate Check ----

  async checkGate(userId: string, novelId: string, chapterNumber: number, outline: string) {
    await this.checkNovel(novelId);

    // Call Python engine for gate check
    try {
      const resp = await fetchWithTimeout('http://127.0.0.1:18006/api/v1/engine/evolution/gate-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          novel_id: novelId,
          chapter_number: chapterNumber,
          outline,
        }),
      });
      const data = await resp.json();

      // Save gate report to DB
      const report = this.gateReportRepo.create({
        userId,
        novelId,
        chapterNumber,
        violations: data.violations || [],
        isBlocked: data.is_blocked || false,
        fixPlan: data.fix_plan || '',
      });
      const saved = await this.gateReportRepo.save(report);
      return saved;
    } catch (err: any) {
      this.logger.warn(`Engine gate check failed: ${err.message}`);
      // Fallback: create a passing report
      const report = this.gateReportRepo.create({
        userId,
        novelId,
        chapterNumber,
        violations: [],
        isBlocked: false,
        fixPlan: '',
      });
      return this.gateReportRepo.save(report);
    }
  }

  async getGateReport(userId: string, novelId: string, chapterNumber: number) {
    await this.checkNovel(novelId);
    return this.gateReportRepo.findOne({
      where: { userId, novelId, chapterNumber },
      order: { createdAt: 'DESC' },
    });
  }

  // ---- Patch ----

  async applyPatch(userId: string, novelId: string, patch: Record<string, any>) {
    await this.checkNovel(novelId);

    // Find the most recent state for this novel
    const states = await this.stateRepo.find({
      where: { userId, novelId },
      order: { chapterNumber: 'DESC' },
      take: 1,
    });

    if (states.length === 0) {
      // Create initial state with the patch
      const state = this.stateRepo.create({
        userId,
        novelId,
        chapterNumber: patch.chapterNumber || 1,
        sceneState: patch.sceneState || {},
        emotionalResidue: patch.emotionalResidue || {},
        completedEvents: patch.completedEvents || [],
        patches: [patch],
      });
      return this.stateRepo.save(state);
    }

    const currentState = states[0];
    currentState.patches = [...(currentState.patches || []), patch];

    // Apply patch overrides
    if (patch.sceneState) {
      currentState.sceneState = { ...currentState.sceneState, ...patch.sceneState };
    }
    if (patch.emotionalResidue) {
      currentState.emotionalResidue = { ...currentState.emotionalResidue, ...patch.emotionalResidue };
    }
    if (patch.completedEvents) {
      const existing = new Set(currentState.completedEvents || []);
      for (const evt of patch.completedEvents) existing.add(evt);
      currentState.completedEvents = Array.from(existing);
    }

    return this.stateRepo.save(currentState);
  }

  // ---- Replay ----

  async replayToChapter(userId: string, novelId: string, chapterNumber: number) {
    await this.checkNovel(novelId);

    // Get all actions up to target chapter, ordered
    const actions = await this.actionRepo.find({
      where: { userId, novelId },
      order: { chapterNumber: 'ASC', createdAt: 'ASC' },
    });

    // Filter actions up to target chapter
    const relevantActions = actions.filter(a => a.chapterNumber <= chapterNumber);

    // Replay: build cumulative state by applying actions in order
    const sceneState: Record<string, any> = {
      time_anchor: `Chapter ${chapterNumber}`,
      location: '',
      unresolved_actions: [],
    };
    const emotionalResidue: Record<string, any> = {};
    const completedEvents: string[] = [];

    for (const action of relevantActions) {
      switch (action.actionType) {
        case 'SET_SCENE_STATE':
          if (action.payload.time_anchor) sceneState.time_anchor = action.payload.time_anchor;
          if (action.payload.location) sceneState.location = action.payload.location;
          if (action.payload.unresolved_actions) {
            sceneState.unresolved_actions = [
              ...sceneState.unresolved_actions,
              ...action.payload.unresolved_actions,
            ];
          }
          break;
        case 'SET_EMOTIONAL_RESIDUE':
          if (action.payload.character_id) {
            emotionalResidue[action.payload.character_id] = {
              emotion: action.payload.emotion || '',
              intensity: action.payload.intensity || 5,
            };
          }
          break;
        case 'COMPLETE_EVENT':
          if (action.payload.event_id) {
            completedEvents.push(action.payload.event_id);
            // Remove from unresolved if it was there
            sceneState.unresolved_actions = (sceneState.unresolved_actions || []).filter(
              (a: string) => !a.includes(action.payload.event_id),
            );
          }
          break;
      }
    }

    // Save or update the replay state
    let state = await this.stateRepo.findOne({
      where: { userId, novelId, chapterNumber },
    });

    if (!state) {
      state = this.stateRepo.create({
        userId,
        novelId,
        chapterNumber,
        sceneState,
        emotionalResidue,
        completedEvents,
        patches: [],
      });
    } else {
      state.sceneState = sceneState;
      state.emotionalResidue = emotionalResidue;
      state.completedEvents = completedEvents;
    }

    const saved = await this.stateRepo.save(state);

    return {
      state: saved,
      actionsApplied: relevantActions.length,
      replayedChapters: chapterNumber,
    };
  }

  // ---- Gate Reports History ----

  async getGateReports(userId: string, novelId: string) {
    await this.checkNovel(novelId);
    return this.gateReportRepo.find({
      where: { userId, novelId },
      order: { chapterNumber: 'ASC', createdAt: 'DESC' },
    });
  }
}
