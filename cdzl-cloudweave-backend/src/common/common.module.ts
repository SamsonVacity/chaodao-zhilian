import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Project } from '../projects/entities/project.entity';
import { ProjectAccessService } from './project-access.service';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Project])],
  providers: [ProjectAccessService],
  exports: [ProjectAccessService],
})
export class CommonModule {}
