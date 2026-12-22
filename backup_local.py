"""Take a verified snapshot of local development data without copying secrets."""
from datetime import datetime, timezone
from pathlib import Path
import shutil
import sqlite3


def main():
    base = Path(__file__).resolve().parent
    source = base / "db.sqlite3"
    if not source.is_file():
        raise SystemExit("No local db.sqlite3 to back up.")
    folder = base / "backups" / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    folder.mkdir(parents=True, exist_ok=False)
    with sqlite3.connect(source.as_uri() + "?mode=ro", uri=True) as db:
        with sqlite3.connect(folder / "db.sqlite3") as snapshot:
            db.backup(snapshot)
            if snapshot.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise SystemExit("Snapshot integrity check failed.")
            if snapshot.execute("PRAGMA foreign_key_check").fetchone():
                raise SystemExit("Snapshot has broken references.")
    if (base / "media").is_dir():
        shutil.copytree(base / "media", folder / "media")
    print("Verified local snapshot:", folder)


if __name__ == "__main__":
    main()
