"""Guarded, explicitly enabled sidecar entry for operator-approved render templates."""
from pathlib import Path

from .output_key import RenderKey
from .render_dispatch import RenderBusy, dispatch_episode


def request_render(handler, payload, *, template_root, prefix, base):
    # No client-controlled workflow, remote endpoint, filename or ownership field.
    if (not isinstance(payload, dict) or set(payload) != {'projectId', 'ep', 'confirm'}
            or payload.get('confirm') is not True):
        return handler._err(400, 'Explicit render confirmation required')
    try:
        RenderKey.allocate(payload['projectId'], payload['ep'])
    except ValueError:
        return handler._err(400, 'Invalid project or episode')
    if not template_root or not Path(template_root).is_absolute() or not base:
        return handler._err(503, 'Video generation is not configured')
    try:
        result = dispatch_episode(payload['projectId'], payload['ep'], Path(template_root), prefix, base)
    except RenderBusy:
        return handler._err(409, 'Check existing render tasks before submitting again')
    except FileNotFoundError:
        return handler._err(404, 'Project, episode or approved workflow unavailable')
    except (ValueError, TypeError, KeyError, AttributeError):
        return handler._err(422, 'Cannot validate render configuration')
    except OSError:
        return handler._err(503, 'Cannot confirm submission; check task records before retrying')
    return handler._json(result, 202)
