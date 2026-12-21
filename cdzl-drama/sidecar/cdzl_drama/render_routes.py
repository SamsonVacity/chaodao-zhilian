"""Render list and playback dispatch for the authenticated drama HTTP handler."""
from .output_key import RenderKey
from .render_catalog import list_videos
from .render_manifest import resolve_video


def _parameter(query, name):
    values = query.get(name, ())
    if len(values) != 1 or not isinstance(values[0], str) or not values[0]:
        raise ValueError('Expected one nonempty parameter')
    return values[0]


def render_request(handler, query, prefix, *, playback=False):
    """Never allow a failed v2 request to fall through to episode-only playback."""
    try:
        project = _parameter(query, 'projectId')
        episode = _parameter(query, 'ep')
        if not playback:
            catalog = list_videos(project, episode, prefix)
            if query.get('includeJobs') == ['1']:
                from .config import config
                from .render_pending import pending_jobs
                published = {item['taskId'] for item in catalog['items']}
                catalog.update(pending_jobs(project, episode, prefix, config.comfy_url, published))
            return handler._json(catalog)
        key = RenderKey(project, episode, _parameter(query, 'taskId'))
        name = _parameter(query, 'name')
        download = _parameter(query, 'download') if 'download' in query else '0'
        if download not in ('0', '1'):
            raise ValueError('Invalid download mode')
        location = resolve_video(key, prefix, name)
    except ValueError:
        return handler._err(400, 'Invalid render parameters')
    except FileNotFoundError:
        return handler._err(404, 'Render unavailable')
    except OSError:
        return handler._err(503, 'Render storage unavailable')
    return handler._stream_render(location, download == '1')
