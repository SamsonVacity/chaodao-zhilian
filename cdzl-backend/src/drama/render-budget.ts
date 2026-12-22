import { ConflictException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { changeResource } from '../resources/ledger';

export type RenderScope = {
  owner: string;
  project: string;
  episode: string;
  /** 提交时的生成规格（画幅比例）与单集时长，按规格核算视频用量 */
  spec?: string | null;
  durationSeconds?: number | null;
};
type Manager = Pick<EntityManager, 'transaction'>;

// Submission is not a terminal outcome. Preserve the hold on a transport timeout.
export async function reserveRender(manager: Manager, scope: RenderScope) {
  const { owner, project, episode } = scope;
  const operation = randomUUID();
  await manager.transaction('READ COMMITTED', async tx => {
    await changeResource(tx, { owner, resource: 'drama_video', operation }, 'reserved', 1);
    const rows = await tx.query(`INSERT INTO resource_render_requests
      (owner_id,operation_id,project_id,episode,phase,spec,duration_seconds)
      VALUES ($1,$2,$3,$4,'submitting',$5,$6)
      ON CONFLICT DO NOTHING RETURNING operation_id`,
      [owner,operation,project,episode, scope.spec ?? null, scope.durationSeconds ?? null]);
    if (rows.length !== 1) throw new ConflictException('已有待核对的分集生成任务');
  });
  return operation;
}

export async function bindRender(manager: Manager, scope: RenderScope, operation: string,
  taskId: string, phase: 'acknowledged' | 'unconfirmed') {
  const { owner, project, episode } = scope;
  await manager.transaction('READ COMMITTED', async tx => {
    const rows = await tx.query(`WITH bound AS (UPDATE resource_render_requests
      SET task_id=$5, phase=$6 WHERE owner_id=$1 AND operation_id=$2 AND project_id=$3 AND episode=$4
      AND phase='submitting' RETURNING 1) SELECT * FROM bound`,[owner,operation,project,episode,taskId,phase]);
    if (rows.length !== 1) throw new ConflictException('无法关联分集生成任务');
  });
}

// Only call for a verified terminal sidecar response, never a client-supplied status.
export async function closeRender(manager: Manager, scope: RenderScope, taskId: string, phase: 'settled'|'released') {
  const { owner, project, episode } = scope;
  return manager.transaction('READ COMMITTED', async tx => {
    // Admission locks the budget before inserting into the pending episode index.
    // Use the same order here, before locking the request or changing index membership.
    // A concurrent retry must read the committed phase after waiting for the budget.
    await tx.query(`SELECT owner_id FROM resource_budgets
      WHERE owner_id=$1 AND resource='drama_video' FOR UPDATE`, [owner]);

    const [request] = await tx.query(`SELECT operation_id,phase FROM resource_render_requests
      WHERE owner_id=$1 AND project_id=$2 AND episode=$3 AND task_id=$4 FOR UPDATE`,[owner,project,episode,taskId]);
    if (!request || request.phase === phase) return false;
    if (!['acknowledged','unconfirmed'].includes(request.phase)) throw new ConflictException('任务已结束');
    await changeResource(tx,{owner,resource:'drama_video',operation:request.operation_id},phase,phase==='settled'?1:0);
    await tx.query('UPDATE resource_render_requests SET phase=$3 WHERE owner_id=$1 AND operation_id=$2',
      [owner,request.operation_id,phase]);
    return true;
  });
}
