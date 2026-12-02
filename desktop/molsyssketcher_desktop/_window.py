"""Own the Qt window, its private origin, and the native file dialogs."""

from pathlib import Path

from depdigest import dep_digest

SCHEME = "molsyssketcher"
HOST = "workspace"
ORIGIN = f"{SCHEME}://{HOST}"
START_URL = ORIGIN + "/index.html"
OUTPUTS = {
    "workspace.json": ("Save workspace", "Workspace (*.json)"),
    "molecular.svg": ("Export molecular SVG", "SVG figure (*.svg)"),
    "interaction.svg": ("Export interaction SVG", "SVG figure (*.svg)"),
}


def _connect_inspector_announcements(page, view):
    from PySide6.QtCore import QFile, QIODevice, QObject, Property, QTimer, Signal, Slot
    from PySide6.QtGui import QAccessible, QAccessibleAnnouncementEvent
    from PySide6.QtWebChannel import QWebChannel
    from PySide6.QtWebEngineCore import QWebEngineScript

    library = QFile(":/qtwebchannel/qwebchannel.js")
    if not library.open(QIODevice.OpenModeFlag.ReadOnly):
        return
    client = bytes(library.readAll()).decode("utf-8")
    library.close()

    class InspectorAnnouncements(QObject):
        availableChanged = Signal()

        def __init__(self, parent):
            super().__init__(parent)
            self._available = QAccessible.isActive()
            self._timer = QTimer(self)
            self._timer.timeout.connect(self._refresh)
            self._timer.start(250)

        def _refresh(self):
            available = QAccessible.isActive()
            if available != self._available:
                self._available = available
                self.availableChanged.emit()

        @Property(bool, notify=availableChanged)
        def available(self):
            return self._available

        @Slot(str)
        def announce(self, message):
            if (
                page.url().toString() != START_URL
                or not view.isVisible()
                or not QAccessible.isActive()
                or len(message) > 65_536
                or "\0" in message
                or not (message.startswith("Selected ") or message == "No selection.")
            ):
                return
            event = QAccessibleAnnouncementEvent(view, message)
            event.setPoliteness(QAccessible.AnnouncementPoliteness.Polite)
            QAccessible.updateAccessibility(event)

    channel = QWebChannel(page)
    endpoint = InspectorAnnouncements(channel)
    channel.registerObject("inspectorAnnouncements", endpoint)
    world = QWebEngineScript.ScriptWorldId.ApplicationWorld.value
    page.setWebChannel(channel, world)
    script = QWebEngineScript()
    script.setName("MolSysSketcher inspector announcements")
    script.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentReady)
    script.setWorldId(world)
    script.setRunsOnSubFrames(False)
    script.setSourceCode(
        client
        + """
        new QWebChannel(qt.webChannelTransport, ({ objects }) => {
          const endpoint = objects.inspectorAnnouncements;
          document.addEventListener("molsyssketcher-inspector-announcement", (event) => {
            const message = event.detail;
            if (
              !endpoint.available ||
              typeof message !== "string" ||
              message.length > 65536 ||
              message.includes("\\0") ||
              !(message.startsWith("Selected ") || message === "No selection.")
            ) return;
            endpoint.announce(message);
            event.preventDefault();
          });
        });
        """
    )
    page.scripts().insert(script)


@dep_digest("PySide6")
def open_window(site):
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
    from PySide6.QtWidgets import QApplication, QFileDialog, QMainWindow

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
            return is_main_frame and url.toString() == START_URL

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

    window = QMainWindow()
    window.setWindowTitle("MolSysSketcher")
    window.resize(1360, 880)
    view = QWebEngineView(window)
    page = WorkspacePage(profile, view)
    view.setPage(page)
    _connect_inspector_announcements(page, view)
    window.setCentralWidget(view)
    output_directory = Path.home()

    def save_file(download):
        nonlocal output_directory
        download.isFinishedChanged.connect(download.deleteLater)
        filename = download.suggestedFileName()
        if download.page() != page or filename not in OUTPUTS:
            download.cancel()
            return
        title, file_filter = OUTPUTS[filename]
        dialog = QFileDialog(window, title, str(output_directory), file_filter)
        dialog.setAcceptMode(QFileDialog.AcceptMode.AcceptSave)
        dialog.setFileMode(QFileDialog.FileMode.AnyFile)
        dialog.setDefaultSuffix(Path(filename).suffix[1:])
        dialog.selectFile(filename)
        if not dialog.exec():
            download.cancel()
            dialog.deleteLater()
            return
        target = Path(dialog.selectedFiles()[0])
        dialog.deleteLater()
        download.setDownloadDirectory(str(target.parent))
        download.setDownloadFileName(target.name)

        def show_result(state):
            if state == QWebEngineDownloadRequest.DownloadState.DownloadCompleted:
                window.statusBar().showMessage(f"Saved {target.name}.", 5000)
            if state == QWebEngineDownloadRequest.DownloadState.DownloadInterrupted:
                window.statusBar().showMessage(f"Could not save {target.name}.", 5000)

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
        window.deleteLater()
        QCoreApplication.sendPostedEvents(None, QEvent.Type.DeferredDelete)
