"""Standalone launcher for the prepared MolSysSketcher workspace."""

from argparse import ArgumentParser


def main(argv=None):
    parser = ArgumentParser(
        prog="molsyssketcher",
        description="Open the MolSysSketcher workspace in a Linux desktop window.",
    )
    parser.parse_args(argv)

    from ._site import (
        DRAFT_EDITOR,
        DRAFT_WORKER,
        SYSTEM_CATALOGUE,
        SYSTEM_WORKER,
        VERIFY_META,
        VERIFY_WORKER,
        read_workspace_site,
    )
    from ._smonitor import WorkspaceInstallationError
    from ._window import open_window

    try:
        site = read_workspace_site()
        worker = DRAFT_WORKER if DRAFT_EDITOR in site else None
        inventory = SYSTEM_WORKER if SYSTEM_CATALOGUE in site else None
        verifier = VERIFY_WORKER if inventory or VERIFY_META in site["index.html"][1] else None
        if any(path is not None and not path.is_file() for path in (worker, inventory, verifier)):
            raise WorkspaceInstallationError()
        return open_window(site, draft_worker=worker, inventory_worker=inventory, verifier=verifier)
    except WorkspaceInstallationError as error:
        parser.exit(1, f"{parser.prog}: {error}\n")
