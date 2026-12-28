"""Back up the running Compose backend's local MariaDB schema without printing secrets."""
from datetime import datetime
import gzip
from pathlib import Path
import re
import shutil
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
EXEC = ["docker", "compose", "exec", "-T"]


def main():
    query = ("import os; from db import query_one; "
             "assert os.environ['DB_HOST']=='db'; "
             "print(query_one('SELECT DATABASE() AS db')['db'])")
    name = subprocess.check_output(
        EXEC + ["backend", "python", "-c", query], cwd=ROOT, text=True
    ).strip()
    if not re.fullmatch(r"[A-Za-z0-9_]{1,64}", name):
        raise ValueError("Unexpected database name")
    folder = ROOT / ".local-archives"
    folder.mkdir(mode=0o700, exist_ok=True)
    path = folder / f"{name}-{datetime.now():%Y%m%d-%H%M%S-%f}.sql.gz"
    pending = path.with_suffix(".gz.partial")
    dump = ('export MYSQL_PWD="$MARIADB_ROOT_PASSWORD"; '
            'exec mariadb-dump -uroot --single-transaction --quick --hex-blob '
            '--skip-lock-tables "$1"')
    command = EXEC + ["db", "sh", "-c", dump, "backup", name]
    with gzip.open(pending, "xb") as stream, subprocess.Popen(
        command, cwd=ROOT, stdout=subprocess.PIPE
    ) as process:
        shutil.copyfileobj(process.stdout, stream)
        if process.wait():
            raise RuntimeError("Database dump failed")
    tables = 0
    completed = False
    with gzip.open(pending, "rb") as stream:
        for line in stream:
            if line.startswith(b"CREATE TABLE "):
                tables += 1
            if line.startswith(b"-- Dump completed on "):
                completed = True
    if not tables or not completed:
        raise RuntimeError("Incomplete backup")
    pending.rename(path)
    print(f"{path.name} ({tables} tables, {path.stat().st_size} bytes)")


if __name__ == "__main__":
    started = time.monotonic()
    ok = False
    try:
        main()
        ok = True
    finally:
        elapsed = int((time.monotonic()-started)*1000)
        # Best effort only. A failed service may be the reason for the backup failure.
        script = ("from db import execute; execute("
                  f"'INSERT INTO service_events(kind,success,elapsed_ms) VALUES (%s,%s,%s)',"
                  f"('backup',{ok},{elapsed}))")
        try:
            subprocess.run(EXEC + ['backend','python','-c',script], cwd=ROOT,timeout=10,check=True)
        except (OSError,subprocess.SubprocessError):
            print('Backup status could not be recorded')
