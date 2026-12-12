"""Run the installed draft worker away from the Qt GUI thread."""

import json
import sys

from PySide6.QtCore import QFile, QIODevice, QObject, QProcess, QTimer, Signal, Slot
from PySide6.QtWebChannel import QWebChannel
from PySide6.QtWebEngineCore import QWebEngineScript

from ._smonitor import WorkspaceInstallationError

INPUT_BYTES = 1_000_000
OUTPUT_BYTES = 2_000_000
DEADLINE_MS = 10_000


def _failure(code):
    return {"status": "failed", "code": code}


def install_draft_provider(page, worker):
    provider = DraftProvider(page, worker)
    channel = QWebChannel(page)
    channel.registerObject("draftProvider", provider)
    page.setWebChannel(channel)

    library = QFile(":/qtwebchannel/qwebchannel.js")
    if not library.open(QIODevice.OpenModeFlag.ReadOnly):
        raise WorkspaceInstallationError()
    script = QWebEngineScript()
    script.setName("MolSysSketcher draft provider")
    script.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentCreation)
    script.setWorldId(QWebEngineScript.ScriptWorldId.MainWorld)
    script.setSourceCode(
        bytes(library.readAll()).decode("utf-8")
        + """
        window.molsyssketcherDraftChannel = new Promise((resolve) => {
          new QWebChannel(qt.webChannelTransport, (channel) => {
            resolve(channel.objects.draftProvider);
          });
        });
        """
    )
    page.scripts().insert(script)
    return provider


class DraftProvider(QObject):
    prepared = Signal(str, str)
    draftSaveFinished = Signal(str, str)

    def __init__(self, parent, worker):
        super().__init__(parent)
        self.worker = worker
        self.process = None
        self.request_id = None

    def _reply(self, request_id, payload):
        self.prepared.emit(request_id, json.dumps(payload, ensure_ascii=True))

    @Slot(str, str)
    def submit(self, request_id, text):
        self._submit(request_id, text, "--draft-stdio", "molecular-draft-result")

    @Slot(str, str)
    def importSource(self, request_id, text):
        self._submit(request_id, text, "--stdio", "molecular-preparation-result")

    def _submit(self, request_id, text, route, result_kind):
        if self.process is not None:
            self._reply(request_id, _failure("provider-busy"))
            return
        try:
            body = text.encode("utf-8") if len(text) <= INPUT_BYTES else b""
        except UnicodeEncodeError:
            body = b""
        if not body or len(body) > INPUT_BYTES:
            self._reply(request_id, _failure("invalid-request"))
            return

        process = QProcess(self)
        process.setProgram(sys.executable)
        process.setArguments(["-I", "-B", str(self.worker), route])
        process.setStandardErrorFile(QProcess.nullDevice())
        self.process = process
        self.request_id = request_id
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
                        (code == 0 and payload.get("kind") == result_kind)
                        or (code == 2 and payload.get("status") == "failed")
                    ):
                        result = payload
                except (ValueError, RecursionError):
                    pass
            try:
                if accepted_id is not None:
                    self._reply(accepted_id, result)
            finally:
                process.deleteLater()

        def start_input():
            process.write(body)
            process.closeWriteChannel()

        def process_error(error):
            if error == QProcess.ProcessError.FailedToStart:
                finish(-1)

        timer.timeout.connect(timeout)
        process.readyReadStandardOutput.connect(collect)
        process.finished.connect(finish)
        process.errorOccurred.connect(process_error)
        process.started.connect(start_input)
        timer.start(DEADLINE_MS)
        process.start()

    @Slot(str)
    def cancel(self, request_id):
        if self.process is not None and self.request_id == request_id:
            self.request_id = None
            self.process.kill()

    def stop(self):
        process = self.process
        if process is not None:
            self.request_id = None
            process.kill()
            process.waitForFinished(1000)
