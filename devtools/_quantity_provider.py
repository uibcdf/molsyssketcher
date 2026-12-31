"""Load a compatible quantity reader only for operations that need it."""


def quantity_provider(caller, error=ImportError):
    from depdigest import check_dependency
    from packaging.version import InvalidVersion, Version

    check_dependency(
        "pyunitwizard",
        caller=caller,
        exception_class=error,
        conda_name="pyunitwizard",
        conda_channel="uibcdf",
    )
    import pyunitwizard as puw

    try:
        if Version(puw.__version__) >= Version("0.29.8"):
            return puw
    except (AttributeError, TypeError, InvalidVersion):
        pass
    raise error("Use PyUnitWizard 0.29.8 or later to process measurements.")
