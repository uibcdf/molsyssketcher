from smonitor.integrations import CatalogException, DiagnosticBundle

from .catalog import CATALOG, META, PACKAGE_ROOT

bundle = DiagnosticBundle(CATALOG, META, PACKAGE_ROOT, bootstrap_policy=False)


class AdapterError(CatalogException):
    def __init__(self, message=None, *, reason="unspecified", **context):
        super().__init__(message, catalog=CATALOG, meta=META, extra={"reason": reason, **context})


class ArgumentError(AdapterError, ValueError):
    catalog_key = "argument"


class MissingProviderError(AdapterError, ImportError):
    catalog_key = "missing"


class UnsupportedProfileError(AdapterError):
    catalog_key = "unsupported"


class CorrespondenceError(AdapterError, ValueError):
    catalog_key = "correspondence"


class DraftSnapshotError(AdapterError, ValueError):
    catalog_key = "draft"


class DraftTopologyError(AdapterError, ValueError):
    catalog_key = "draft-topology"


class QuantityError(AdapterError, ValueError):
    catalog_key = "quantity"


class MeasurementError(QuantityError):
    """A named physical field violates its receiving profile."""


class ReaderError(MeasurementError):
    catalog_key = "reader"


class NegativeLengthError(MeasurementError):
    catalog_key = "negative-length"


class ChargeSignError(MeasurementError):
    catalog_key = "charge-sign"


class AngleUnitError(MeasurementError):
    catalog_key = "angle-unit"


class AngleRangeError(MeasurementError):
    catalog_key = "angle-range"


class CriteriaError(MeasurementError):
    catalog_key = "criteria"


class IonicDistanceError(MeasurementError):
    catalog_key = "ionic-distance"


class HydrogenDistanceError(MeasurementError):
    catalog_key = "hydrogen-distance"


class HydrogenAngleError(MeasurementError):
    catalog_key = "hydrogen-angle"


class GeometryMismatchError(MeasurementError):
    catalog_key = "geometry"


class GeometryUnavailableError(AdapterError):
    catalog_key = "geometry-unavailable"


class ProviderError(AdapterError):
    catalog_key = "execution"
