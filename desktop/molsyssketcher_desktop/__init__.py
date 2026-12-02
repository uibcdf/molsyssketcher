"""Standalone launcher for the prepared MolSysSketcher workspace."""

from argparse import ArgumentParser


def main(argv=None):
    parser = ArgumentParser(
        prog="molsyssketcher",
        description="Open the MolSysSketcher workspace in a Linux desktop window.",
    )
    parser.parse_args(argv)

    from ._site import read_workspace_site
    from ._smonitor import WorkspaceInstallationError
    from ._window import open_window

    try:
        return open_window(read_workspace_site())
    except WorkspaceInstallationError as error:
        parser.exit(1, f"{parser.prog}: {error}\n")
