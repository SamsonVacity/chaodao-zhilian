import { Project } from '../../projects/entities/project.entity';
import { Chapter } from '../../chapters/entities/chapter.entity';

export interface ExportResult {
  filePath: string;
  fileSize: number;
}

export interface ExportStrategy {
  readonly format: string;
  readonly extension: string;
  export(project: Project, chapters: Chapter[], exportDir: string, timestamp: number): ExportResult;
}
