import { Project } from '../../projects/entities/project.entity';

export interface StageContext {
  project: Project;
  model: string;
  chapters?: number;
  wordsPerChapter?: number;
}

export interface StageResult {
  stage: string;
  success: boolean;
  message?: string;
}
