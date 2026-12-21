"""Offline playback index for already published receipts (no model or network I/O)."""
from .render_catalog import list_videos
from .output_key import RenderKey
from .render_manifest import resolve_video


def check_episode(project_id: str, episode: str, prefix: str) -> dict:
    """Verify that each catalog record resolves using just its public identity.

    Does not assert that remote media bytes exist. Intended for migration rehearsals.
    """
    catalog = list_videos(project_id, episode, prefix)
    checked = 0
    unresolved = catalog['unavailable']
    for item in catalog['items']:
        try:
            key = RenderKey(item['projectId'], item['episode'], item['taskId'])
            if key.project_id != project_id or key.episode != episode:
                raise ValueError('Unexpected project or episode')
            resolve_video(key, prefix, item['name'])
        except (FileNotFoundError, ValueError, KeyError):
            unresolved += 1
        else:
            checked += 1
    return {'verifiedFiles': checked, 'unavailableReceipts': catalog['unavailable'],
            'unresolvedFiles': unresolved - catalog['unavailable']}
