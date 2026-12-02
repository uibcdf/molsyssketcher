"""Diagnostics for the private development launcher."""

from smonitor.integrations import CatalogException

CATALOG = {
    "installation": {
        "code": "MSS-DESKTOP-INSTALLATION",
        "source": "molsyssketcher.desktop",
        "category": "installation",
        "level": "ERROR",
    },
}
CODES = {
    "MSS-DESKTOP-INSTALLATION": {
        "message": "The installed MolSysSketcher workspace is incomplete or damaged.",
        "metadata_message": "The installed MolSysSketcher workspace failed its integrity check.",
        "hint": "Reinstall the same verified development artifact.",
    },
}
META = {"issues_url": "https://git.uibcdf.org/MolI/molsyssketcher/issues/58"}
SIGNALS = {}


class WorkspaceInstallationError(CatalogException):
    catalog_key = "installation"

    def __init__(self, message=None):
        super().__init__(message, catalog=CATALOG, meta=META)
