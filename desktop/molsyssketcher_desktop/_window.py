"""Own the Qt window, its private origin, and the native file dialogs."""

from pathlib import Path

from depdigest import dep_digest

SCHEME = "molsyssketcher"
HOST = "workspace"
ORIGIN = f"{SCHEME}://{HOST}"
START_URL = ORIGIN + "/index.html"
OUTPUTS = {
    "workspace.json": ("Save workspace", "Workspace (*.json)"),
    "system-session.json": ("Save system session", "System session (*.json)"),
    "new-system-session.json": ("Save new system session", "System session (*.json)"),
    "molecular.json": ("Save molecule", "Molecular view (*.json)"),
    "interaction.json": ("Save diagram", "Interaction diagram (*.json)"),
    "molecular-draft.json": ("Save draft", "Molecular draft (*.json)"),
    "molecular-draft.smi": ("Export draft SMILES", "SMILES (*.smi)"),
    "molecular-draft.mol": ("Export draft MOL", "MOL (*.mol)"),
    "validated-molecular-draft.json": ("Export for MolSysMT", "Validated molecular draft (*.json)"),
    "molecular-source.smi": ("Export original SMILES", "SMILES (*.smi)"),
    "molecular-source.mol": ("Export original MOL", "MOL (*.mol)"),
    "molecular-source.sdf": ("Export original SDF", "SDF (*.sdf)"),
    "molecular.svg": ("Export molecular SVG", "SVG figure (*.svg)"),
    "interaction.svg": ("Export interaction SVG", "SVG figure (*.svg)"),
    "comparison-evidence.csv": ("Export comparison evidence", "CSV table (*.csv)"),
    "comparison-measurements.csv": ("Export comparison measurements", "CSV table (*.csv)"),
    "comparison.svg": ("Export structure comparison", "SVG figure (*.svg)"),
    "temporal-coverage.csv": ("Export sample coverage", "CSV table (*.csv)"),
    "temporal-relations.csv": ("Export relation presence", "CSV table (*.csv)"),
    "temporal-presence.svg": ("Export temporal presence", "SVG figure (*.svg)"),
    "atom-properties.csv": ("Export listed atom properties", "CSV table (*.csv)"),
    "interaction-measurements.csv": ("Export visible measurements", "CSV table (*.csv)"),
    "interaction-participants.csv": ("Export visible participants", "CSV table (*.csv)"),
}


@dep_digest("PySide6")
def open_window(site, *, draft_worker=None, inventory_worker=None, verifier=None):
    from PySide6.QtCore import QBuffer, QCoreApplication, QEvent, QIODevice, QUrl
    from PySide6.QtWebEngineCore import (
        QWebEngineDownloadRequest,
        QWebEnginePage,
        QWebEngineProfile,
        QWebEngineUrlRequestInterceptor,
        QWebEngineUrlRequestJob,
        QWebEngineUrlScheme,
        QWebEngineUrlSchemeHandler,
    )
    from PySide6.QtWebEngineWidgets import QWebEngineView
    from PySide6.QtWidgets import QApplication, QFileDialog, QMainWindow, QMessageBox

    def is_workspace_url(url):
        return (
            url.scheme() == SCHEME
            and url.authority() == HOST
            and not url.hasQuery()
            and url.path()[1:] in site
        )

    class WorkspaceScheme(QWebEngineUrlSchemeHandler):
        def requestStarted(self, job):
            if job.requestMethod() != b"GET" or not is_workspace_url(job.requestUrl()):
                job.fail(QWebEngineUrlRequestJob.Error.UrlNotFound)
                return
            mime, data = site[job.requestUrl().path()[1:]]
            buffer = QBuffer(job)
            buffer.setData(data)
            buffer.open(QIODevice.OpenModeFlag.ReadOnly)
            job.reply(mime, buffer)

    class WorkspaceRequests(QWebEngineUrlRequestInterceptor):
        def interceptRequest(self, info):
            url = info.requestUrl()
            allowed = (
                is_workspace_url(url)
                or url.scheme() == "data"
                or url.toString().startswith("blob:" + ORIGIN + "/")
            )
            if not allowed:
                info.block(True)

    class WorkspacePage(QWebEnginePage):
        def acceptNavigationRequest(self, url, navigation_type, is_main_frame):
            if is_main_frame:
                return url.toString() == START_URL
            return "structure.html" in site and url.toString() == ORIGIN + "/structure.html"

        def javaScriptConfirm(self, securityOrigin, msg):
            # The private workspace requests confirmation only on beforeunload.
            buttons = QMessageBox.StandardButton
            answer = QMessageBox.warning(
                window,
                "Unsaved draft",
                "Discard your draft changes? Choose Cancel to return and save the draft.",
                buttons.Cancel | buttons.Discard,
                buttons.Cancel,
            )
            return answer == buttons.Discard

    class WorkspaceWindow(QMainWindow):
        closing = False

        def closeEvent(self, event):
            if self.closing or provider is None:
                super().closeEvent(event)
                return
            # A widget close alone bypasses WebEngine's beforeunload checks.
            event.ignore()
            page.triggerAction(QWebEnginePage.WebAction.RequestClose)

        def finish_close(self):
            self.closing = True
            self.close()

    scheme = QWebEngineUrlScheme(SCHEME.encode("ascii"))
    scheme.setSyntax(QWebEngineUrlScheme.Syntax.Host)
    scheme.setFlags(
        QWebEngineUrlScheme.Flag.SecureScheme
        | QWebEngineUrlScheme.Flag.CorsEnabled
        | QWebEngineUrlScheme.Flag.FetchApiAllowed
    )
    QWebEngineUrlScheme.registerScheme(scheme)
    application = QApplication(["molsyssketcher"])
    application.setApplicationName("MolSysSketcher")
    profile = QWebEngineProfile(application)
    handler = WorkspaceScheme(profile)
    interceptor = WorkspaceRequests(profile)
    profile.installUrlSchemeHandler(scheme.name(), handler)
    profile.setUrlRequestInterceptor(interceptor)

    window = WorkspaceWindow()
    window.setWindowTitle("MolSysSketcher")
    window.resize(1360, 880)
    view = QWebEngineView(window)
    page = WorkspacePage(profile, view)
    page.windowCloseRequested.connect(window.finish_close)
    provider = None
    if draft_worker is not None or inventory_worker is not None or verifier is not None:
        from ._draft_provider import install_workspace_provider

        provider = install_workspace_provider(page, draft_worker, inventory_worker, verifier)
    view.setPage(page)
    window.setCentralWidget(view)
    output_directory = Path.home()

    def save_file(download):
        nonlocal output_directory
        download.isFinishedChanged.connect(download.deleteLater)
        filename = download.suggestedFileName()
        if download.page() != page or filename not in OUTPUTS:
            download.cancel()
            return
        draft_url = download.url().toString() if filename == "molecular-draft.json" else None

        def report_draft(outcome):
            if provider is not None and draft_url is not None:
                provider.draftSaveFinished.emit(draft_url, outcome)

        title, file_filter = OUTPUTS[filename]
        dialog = QFileDialog(window, title, str(output_directory), file_filter)
        dialog.setAcceptMode(QFileDialog.AcceptMode.AcceptSave)
        dialog.setFileMode(QFileDialog.FileMode.AnyFile)
        dialog.setDefaultSuffix(Path(filename).suffix[1:])
        dialog.selectFile(filename)
        if not dialog.exec():
            download.cancel()
            report_draft("canceled")
            dialog.deleteLater()
            return
        target = Path(dialog.selectedFiles()[0])
        dialog.deleteLater()
        download.setDownloadDirectory(str(target.parent))
        download.setDownloadFileName(target.name)

        def show_result(state):
            if state == QWebEngineDownloadRequest.DownloadState.DownloadCompleted:
                window.statusBar().showMessage(f"Saved {target.name}.", 5000)
                report_draft("saved")
            elif state in (
                QWebEngineDownloadRequest.DownloadState.DownloadInterrupted,
                # Qt can cancel after dialog acceptance if it cannot create the directory.
                QWebEngineDownloadRequest.DownloadState.DownloadCancelled,
            ):
                window.statusBar().showMessage(f"Could not save {target.name}.", 5000)
                report_draft("failed")

        download.stateChanged.connect(show_result)
        output_directory = target.parent
        download.accept()

    def show_load_failure(success):
        if not success:
            window.statusBar().showMessage("The installed workspace could not be loaded.")

    profile.downloadRequested.connect(save_file)
    view.loadFinished.connect(show_load_failure)
    view.setUrl(QUrl(START_URL))
    window.show()
    view.setFocus()
    try:
        return application.exec()
    finally:
        if provider is not None:
            provider.stop()
        window.deleteLater()
        QCoreApplication.sendPostedEvents(None, QEvent.Type.DeferredDelete)
