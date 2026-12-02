import logging
import os
import time

import pytest
from fastapi.testclient import TestClient

import backend.app.temp_storage as temp_storage
from backend.app.config import load_settings
from backend.app.main import create_app
from backend.app.temp_storage import ORPHAN_MIN_AGE_SECONDS, sweep_orphans

OLD = "a" * 64 + ".tmp"
OLD_TWO = "b" * 64 + ".tmp"
RECENT = "c" * 64 + ".tmp"
DAY = ORPHAN_MIN_AGE_SECONDS


@pytest.fixture
def settings(monkeypatch, tmp_path):
    monkeypatch.setenv("CAREERPILOT_TEMP_DIR", str(tmp_path / "private"))
    return load_settings()


def make(directory, name, age=0, content=b"private cv text"):
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / name
    path.write_bytes(content)
    stamp = time.time() - age
    os.utime(path, (stamp, stamp))
    return path


def test_deletes_only_old_matching_regular_files(settings):
    directory = settings.temp_dir
    old = make(directory, OLD, DAY + 5)
    boundary = make(directory, OLD_TWO, DAY + 1)
    recent = make(directory, RECENT, DAY - 3600)
    unrelated = [
        make(directory, "notes.txt", DAY * 3),
        make(directory, "g" * 64 + ".tmp", DAY * 3),
        make(directory, "a" * 63 + ".tmp", DAY * 3),
        make(directory, "a" * 64 + ".tmp.bak", DAY * 3),
    ]
    (directory / ("d" * 64 + ".tmp")).mkdir()
    result = sweep_orphans(settings)
    assert (result.status, result.deleted, result.failed) == ("completed", 2, 0)
    assert not old.exists() and not boundary.exists()
    assert recent.exists()
    assert all(path.exists() for path in unrelated)
    assert (directory / ("d" * 64 + ".tmp")).is_dir()


def test_exactly_24_hours_is_eligible(settings):
    path = make(settings.temp_dir, OLD, 0)
    now = path.stat().st_mtime + DAY
    assert sweep_orphans(settings, now=now).deleted == 1
    assert not path.exists()


def test_sweep_is_idempotent(settings):
    make(settings.temp_dir, OLD, DAY * 2)
    assert sweep_orphans(settings).deleted == 1
    assert sweep_orphans(settings).deleted == 0


def test_symlinks_are_not_followed_or_deleted(settings, tmp_path):
    outside = make(tmp_path / "outside", "target.dat", DAY * 5)
    link = settings.temp_dir / OLD
    settings.temp_dir.mkdir(parents=True)
    try:
        link.symlink_to(outside)
    except (OSError, NotImplementedError):
        pytest.skip("Symlinks are unavailable.")
    result = sweep_orphans(settings)
    assert result.deleted == 0
    assert link.is_symlink() and outside.exists()


def test_entries_reported_as_symlinks_by_lstat_are_skipped(settings, monkeypatch):
    path = make(settings.temp_dir, OLD, DAY * 5)
    real_lstat = os.lstat

    class Link:
        st_mode = 0o120777
        st_mtime = 0

    monkeypatch.setattr(
        temp_storage.os, "lstat", lambda p: Link() if str(p).endswith(OLD) else real_lstat(p)
    )
    assert sweep_orphans(settings).deleted == 0
    assert path.exists()


def test_missing_directory_is_not_a_failure(settings, caplog):
    with caplog.at_level(logging.WARNING):
        result = sweep_orphans(settings)
    assert result.status == "completed" and result.deleted == 0
    assert caplog.text == ""


def test_directory_path_that_is_a_file_warns_without_claiming_success(settings, caplog):
    settings.temp_dir.parent.mkdir(parents=True, exist_ok=True)
    settings.temp_dir.write_bytes(b"x")
    with caplog.at_level(logging.WARNING):
        result = sweep_orphans(settings)
    assert result.status == "failed"
    assert "retried at a later startup" in caplog.text
    assert str(settings.temp_dir) not in caplog.text


def test_unreadable_directory_warns_with_metadata_only(settings, monkeypatch, caplog):
    settings.temp_dir.mkdir(parents=True)

    def denied(path):
        raise PermissionError(f"denied {path}")

    monkeypatch.setattr(temp_storage.os, "scandir", denied)
    with caplog.at_level(logging.WARNING):
        result = sweep_orphans(settings)
    assert result.status == "failed"
    assert "PermissionError" in caplog.records[0].error_type
    assert str(settings.temp_dir) not in caplog.text


def test_deletion_failure_is_reported_and_remaining_files_are_swept(settings, monkeypatch, caplog):
    first = make(settings.temp_dir, OLD, DAY * 2)
    second = make(settings.temp_dir, OLD_TWO, DAY * 2)
    real_unlink = os.unlink

    def flaky(path, *args, **kwargs):
        if str(path).endswith(OLD):
            raise PermissionError("locked")
        return real_unlink(path, *args, **kwargs)

    monkeypatch.setattr(temp_storage.os, "unlink", flaky)
    with caplog.at_level(logging.WARNING):
        result = sweep_orphans(settings)
    assert (result.status, result.deleted, result.failed) == ("completed-with-failures", 1, 1)
    assert first.exists() and not second.exists()
    assert "retried at a later startup" in caplog.text
    assert OLD not in caplog.text and str(settings.temp_dir) not in caplog.text
    monkeypatch.undo()
    assert sweep_orphans(settings).deleted == 1


def test_startup_runs_sweep_and_failure_does_not_block_startup(settings, monkeypatch):
    old = make(settings.temp_dir, OLD, DAY * 2)
    recent = make(settings.temp_dir, RECENT, 10)
    with TestClient(create_app()) as client:
        assert client.get("/health").json() == {"status": "ok"}
        assert client.app.state.orphan_sweep.deleted == 1
    assert not old.exists() and recent.exists()

    def explode(_settings):
        raise RuntimeError("secret detail")

    import backend.app.main as main_module

    monkeypatch.setattr(main_module, "sweep_orphans", explode)
    with TestClient(create_app()) as client:
        assert client.get("/health").status_code == 200
        assert client.app.state.orphan_sweep.status == "failed"
