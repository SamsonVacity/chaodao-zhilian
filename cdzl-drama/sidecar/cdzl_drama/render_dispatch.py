"""Submit one explicitly approved, episode-specific server template. No graph from clients."""
import threading
from pathlib import Path
from urllib.error import URLError

from .render_preflight import approved_graph
from .render_adapter import RenderSubmission
from .render_catalog import list_videos
from .render_pending import pending_jobs
from .workspace_scope import current_workspace


class RenderBusy(RuntimeError):
    """An episode has a submission in progress or a receipt requiring review."""


_dispatching = set()
_dispatch_lock = threading.Lock()


def dispatch_episode(project_id: str, episode: str, template_root: Path, prefix: str, base: str):
    slot = (current_workspace().root, project_id, episode)
    with _dispatch_lock:
        if slot in _dispatching:
            raise RenderBusy('Submission in progress')
        _dispatching.add(slot)
    try:
        catalog = list_videos(project_id, episode, prefix)
        published = {item['taskId'] for item in catalog['items']}
        pending = pending_jobs(project_id, episode, prefix, base, published)
        if pending['jobs'] or pending['unreadableJobs']:
            raise RenderBusy('Reconcile the existing submission first')
        return _dispatch_once(project_id, episode, template_root, prefix, base)
    finally:
        with _dispatch_lock:
            _dispatching.discard(slot)


def _dispatch_once(project_id: str, episode: str, template_root: Path, prefix: str, base: str):
    """Use a dedicated operator-managed directory outside user-writable storage."""
    graph = approved_graph(project_id, episode, template_root, prefix)
    job = RenderSubmission(project_id, episode, graph, prefix, base)
    try:
        job.submit()
    except (URLError, OSError, ValueError):
        # Only a durable intent permits reporting an uncertain submission.
        from .render_checkpoint import submission_state
        state = submission_state(job.key, prefix, base.rstrip('/'))
    else:
        state = 'acknowledged'
    return {'taskId': job.key.task_id, 'state': state}
