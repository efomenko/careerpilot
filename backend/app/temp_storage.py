import logging
import os
import re
import secrets
import stat
import time
from dataclasses import dataclass

from .config import ConfigurationError, Settings, validate_temp_dir

ORPHAN_MIN_AGE_SECONDS = 24 * 60 * 60
_TEMP_NAME = re.compile(r"[0-9a-f]{64}\.tmp")
_logger = logging.getLogger("careerpilot.cleanup")


class TemporaryStorageError(Exception):
    pass


@dataclass(frozen=True)
class OrphanSweepResult:
    status: str  # "completed", "completed-with-failures" or "failed"
    deleted: int = 0
    failed: int = 0


def sweep_orphans(settings: Settings, now: float | None = None) -> OrphanSweepResult:
    """Delete old server-generated temporary files left by earlier runs.

    Only regular, non-symlink files named like TemporaryStorage output and at
    least 24 hours old are removed. Files merely become eligible at a startup;
    this is not a deletion deadline. Logs carry counts and error class names only.
    """
    current = time.time() if now is None else now
    deleted = 0
    failed = 0
    try:
        directory = validate_temp_dir(str(settings.temp_dir))
        try:
            with os.scandir(directory) as scan:
                entries = list(scan)
        except FileNotFoundError:
            return OrphanSweepResult("completed")
        for entry in entries:
            try:
                if _TEMP_NAME.fullmatch(entry.name) is None:
                    continue
                info = os.lstat(entry.path)
                if not stat.S_ISREG(info.st_mode):
                    continue
                if current - info.st_mtime < ORPHAN_MIN_AGE_SECONDS:
                    continue
                os.unlink(entry.path)
                deleted += 1
            except FileNotFoundError:
                continue
            except OSError:
                failed += 1
    except (ConfigurationError, OSError) as error:
        _logger.warning(
            "Temporary-file orphan sweep failed; it will be retried at a later startup.",
            extra={"error_type": type(error).__name__},
        )
        return OrphanSweepResult("failed", deleted, failed)
    if failed:
        _logger.warning(
            "Temporary-file orphan sweep could not delete %d eligible file(s); "
            "they will be retried at a later startup.",
            failed,
        )
        return OrphanSweepResult("completed-with-failures", deleted, failed)
    return OrphanSweepResult("completed", deleted, 0)


class TemporaryStorage:
    def __init__(self, settings: Settings):
        self._directory = validate_temp_dir(str(settings.temp_dir))
        self._owned: set[str] = set()

    def _check_directory(self) -> None:
        try:
            if validate_temp_dir(str(self._directory)) != self._directory:
                raise TemporaryStorageError("Temporary directory changed.")
        except ConfigurationError:
            raise TemporaryStorageError("Temporary directory is unavailable.") from None

    def save(self, data: bytes) -> str:
        if not isinstance(data, bytes):
            raise TypeError("Temporary data must be bytes.")
        self._check_directory()
        name = f"{secrets.token_hex(32)}.tmp"
        path = self._directory / name
        created = False
        try:
            self._directory.mkdir(mode=0o700, parents=True, exist_ok=True)
            self._check_directory()
            descriptor = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            created = True
            with os.fdopen(descriptor, "wb") as file:
                file.write(data)
        except OSError:
            if created:
                try:
                    path.unlink()
                except OSError:
                    raise TemporaryStorageError(
                        "Temporary data could not be saved or cleaned up."
                    ) from None
            raise TemporaryStorageError("Temporary data could not be saved.") from None
        self._owned.add(name)
        return name

    def delete(self, name: str) -> None:
        self._validate_name(name)
        try:
            (self._directory / name).unlink()
        except OSError:
            raise TemporaryStorageError("Temporary data could not be deleted.") from None
        self._owned.remove(name)

    def read(self, name: str) -> bytes:
        self._validate_name(name)
        try:
            return (self._directory / name).read_bytes()
        except OSError:
            raise TemporaryStorageError("Temporary data could not be read.") from None

    def _validate_name(self, name: str) -> None:
        if (
            not isinstance(name, str)
            or re.fullmatch(r"[0-9a-f]{64}\.tmp", name) is None
            or name not in self._owned
        ):
            raise TemporaryStorageError("Invalid temporary file identifier.")
        self._check_directory()
