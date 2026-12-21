"""Per-request boundary for the stdlib HTTP handler; no process-wide path mutation."""
from contextlib import ExitStack
from http.server import BaseHTTPRequestHandler
from pathlib import Path

from .workspace_scope import authenticated_workspace


class WorkspaceHTTPHandler(BaseHTTPRequestHandler):
    """Subclass and provide a dedicated account directory and service key at startup."""
    workspace_base: Path | None = None
    workspace_service_key: str = ''

    def handle_one_request(self):
        # A keep-alive connection can serve multiple users. Bind after parsing the
        # headers, then always reset on return, disconnect or application error.
        with ExitStack() as request_scope:
            self._request_scope = request_scope
            return super().handle_one_request()

    def parse_request(self):
        if not super().parse_request():
            return False
        if self.workspace_base is None or not self.workspace_service_key:
            self.send_error(503, 'Workspace configuration unavailable')
            return False
        try:
            self._request_scope.enter_context(authenticated_workspace(
                self.workspace_base, self.headers, self.workspace_service_key,
            ))
        except PermissionError:
            self.send_error(403, 'Workspace authorization required')
            return False
        return True
