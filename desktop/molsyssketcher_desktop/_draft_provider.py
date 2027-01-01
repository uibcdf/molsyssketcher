"""Supervise installed workspace workers away from the Qt GUI thread."""

import base64
import json
import sys
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic

from PySide6.QtCore import (
    QFile,
    QIODevice,
    QObject,
    QProcess,
    QProcessEnvironment,
    QTimer,
    Signal,
    Slot,
)
from PySide6.QtWebChannel import QWebChannel
from PySide6.QtWebEngineCore import QWebEngineScript

from ._smonitor import WorkspaceInstallationError

INPUT_BYTES = 1_000_000
SYSTEM_BYTES = 8 * 1024**2
OUTPUT_BYTES = 2_000_000
DEADLINE_MS = 10_000


def _failure(code):
    return {"status": "failed", "code": code}


def install_workspace_provider(page, worker, inventory, verifier):
    provider = WorkspaceProvider(page, worker, inventory, verifier)
    channel = QWebChannel(page)
    channel.registerObject("workspaceProvider", provider)
    page.setWebChannel(channel)

    library = QFile(":/qtwebchannel/qwebchannel.js")
    if not library.open(QIODevice.OpenModeFlag.ReadOnly):
        raise WorkspaceInstallationError()
    script = QWebEngineScript()
    script.setName("MolSysSketcher workspace provider")
    script.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentCreation)
    script.setWorldId(QWebEngineScript.ScriptWorldId.MainWorld)
    script.setSourceCode(
        bytes(library.readAll()).decode("utf-8")
        + """
        window.molsyssketcherProvider = new Promise((resolve) => {
          // A reload gets a new QWebChannel whose callback IDs start at zero.
          // Scope echoed IDs to this document, including the initial handshake.
          // Worker keys and signals use the application's separate protocol.
          const native = qt.webChannelTransport;
          const prefix = crypto.randomUUID() + "/";
          const calls = new Map();
          const transport = {
            send(text) {
              const message = JSON.parse(text);
              if (!Object.hasOwn(message, "id")) return native.send(text);
              const id = prefix + message.id;
              calls.set(id, message.id);
              native.send(JSON.stringify({...message, id}));
            }
          };
          native.onmessage = ({data}) => {
            const message = typeof data === "string" ? JSON.parse(data) : data;
            if (message.type !== QWebChannelMessageTypes.response)
              return transport.onmessage({data: message});
            if (!calls.has(message.id)) return;
            const id = calls.get(message.id);
            calls.delete(message.id);
            transport.onmessage({data: {...message, id}});
          };
          new QWebChannel(transport, (channel) => {
            resolve(channel.objects.workspaceProvider);
          });
        });
        """
        + ("window.molsyssketcherDraftChannel = window.molsyssketcherProvider;" if worker else "")
    )
    page.scripts().insert(script)
    return provider


@dataclass(frozen=True)
class _Request:
    key: str
    worker: Path
    kind: str
    body: bytes
    route: str | None
    binary: bool
    deadline: float


class WorkspaceProvider(QObject):
    prepared = Signal(str, str)
    draftSaveFinished = Signal(str, str)

    def __init__(self, parent, worker, inventory, verifier=None):
        super().__init__(parent)
        self.worker = worker
        self.inventory = inventory
        self.verifier = verifier
        self.process = None
        self.request_id = None
        self._kind = None
        self._waiting = None

    def _reply(self, request_id, payload):
        self.prepared.emit(request_id, json.dumps(payload, ensure_ascii=True))

    @Slot(str, str)
    def submit(self, request_id, text):
        self._submit(request_id, text, self.worker, "molecular-draft-result", route="--draft-stdio")

    @Slot(str, str)
    def importSource(self, request_id, text):
        self._submit(request_id, text, self.worker, "molecular-preparation-result", route="--stdio")

    @Slot(str, str)
    def inspectSystem(self, request_id, text):
        self._submit(request_id, text, self.inventory, "h5msm-analysis-inventory", binary=True)

    @Slot(str, str)
    def inspectStructure(self, request_id, text):
        self._submit(
            request_id,
            text,
            self.inventory,
            "h5msm-analysis-inventory",
            route="--structure",
            binary=True,
        )

    @Slot(str, str)
    def verifyPage(self, request_id, text):
        self._submit(request_id, text, self.verifier, "interaction-page-verification")

    def _submit(self, request_id, text, worker, result_kind, *, route=None, binary=False):
        # An automatic RDKit refresh can overlap an independent page read.
        # Admit one such pair, in either order. All other contention stays visible.
        if self.process is not None:
            pair = {self._kind, result_kind}
            if (
                self._waiting is not None
                or request_id == self.request_id
                or "molecular-draft-result" not in pair
                or not pair.intersection(
                    {"h5msm-analysis-inventory", "interaction-page-verification"}
                )
            ):
                self._reply(request_id, _failure("provider-busy"))
                return
        if worker is None:
            self._reply(request_id, _failure("provider-unavailable"))
            return
        limit = SYSTEM_BYTES + (4096 if route == "--structure" else 0) if binary else INPUT_BYTES
        try:
            if binary:
                body = (
                    base64.b64decode(text, validate=True)
                    if len(text) <= 4 * ((limit + 2) // 3)
                    else b""
                )
            else:
                body = text.encode("utf-8") if len(text) <= limit else b""
        except ValueError:
            body = b""
        if not body or len(body) > limit:
            self._reply(request_id, _failure("invalid-request"))
            return

        job = _Request(
            request_id, worker, result_kind, body, route, binary, monotonic() + DEADLINE_MS / 1000
        )
        if self.process is not None:
            self._waiting = job
        else:
            self._start(job)

    def _start(self, job):
        remaining_ms = round((job.deadline - monotonic()) * 1000)
        if remaining_ms <= 0:
            self._reply(job.key, _failure("provider-timeout"))
            return
        try:
            scratch = TemporaryDirectory(prefix="sketcher-h5msm-") if job.binary else None
        except OSError:
            self._reply(job.key, _failure("provider-failed"))
            return
        process = QProcess(self)
        if scratch:
            environment = QProcessEnvironment.systemEnvironment()
            environment.insert("TMPDIR", scratch.name)
            process.setProcessEnvironment(environment)
        process.setProgram(sys.executable)
        process.setArguments(["-I", "-B", str(job.worker), *([job.route] if job.route else [])])
        process.setStandardErrorFile(QProcess.nullDevice())
        self.process = process
        self.request_id = job.key
        self._kind = job.kind
        data = bytearray()
        timed_out = False
        overflow = False
        timer = QTimer(process)
        timer.setSingleShot(True)

        def timeout():
            nonlocal timed_out
            timed_out = True
            process.kill()

        def collect():
            nonlocal overflow
            chunk = process.readAllStandardOutput()
            if len(chunk) + len(data) > OUTPUT_BYTES:
                overflow = True
                process.kill()
            elif not overflow:
                data.extend(bytes(chunk))

        def finish(code):
            if self.process is not process:
                return
            timer.stop()
            collect()
            self.process = None
            accepted_id = self.request_id
            self.request_id = None
            result = _failure("provider-timeout" if timed_out else "provider-failed")
            if not timed_out and not overflow:
                try:
                    payload = json.loads(data)
                    if isinstance(payload, dict) and (
                        (code == 0 and payload.get("kind") == job.kind)
                        or (code == 2 and payload.get("status") == "failed")
                    ):
                        result = payload
                except (ValueError, RecursionError):
                    pass
            try:
                if scratch:
                    scratch.cleanup()
                self._kind = None
                waiting, self._waiting = self._waiting, None
                if waiting is not None:
                    self._start(waiting)
                if accepted_id is not None:
                    self._reply(accepted_id, result)
            finally:
                process.deleteLater()

        def start_input():
            process.write(job.body)
            process.closeWriteChannel()

        def process_error(error):
            if error == QProcess.ProcessError.FailedToStart:
                finish(-1)

        timer.timeout.connect(timeout)
        process.readyReadStandardOutput.connect(collect)
        process.finished.connect(finish)
        process.errorOccurred.connect(process_error)
        process.started.connect(start_input)
        timer.start(remaining_ms)
        process.start()

    @Slot(str)
    def cancel(self, request_id):
        if self._waiting is not None and self._waiting.key == request_id:
            self._waiting = None
            return
        if self.process is not None and self.request_id == request_id:
            self.request_id = None
            self.process.kill()

    def stop(self):
        self._waiting = None
        process = self.process
        if process is not None:
            self.request_id = None
            process.kill()
            process.waitForFinished(1000)
