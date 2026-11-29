"""Stage the public, content-pinned Siso Go proxy for the hosted build check."""

import base64
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

LOCK_SHA = "61401ee533f8c48aaff4ac4d305e9b8dd46c761caa3ea24557151986e19d6c68"
PROXY = "https://proxy.golang.org/"
EXPECTED_BYTES = 184_758_578
RAW_RECEIPT_SHA = "58319b7e9e123b535b457bd9bb38aad497ba649837853d5c6c883558df7a9445"
MAX_BYTES = 200_000_000
MAX_UNPACKED = 2 * 1024**3
MAX_MEMBER_COUNT = 100_000
FILE_LIMIT = {"mod": 1024**2, "info": 65536, "zip": 100 * 1024**2}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def escape(name):
    for part in name.split("/"):
        assert re.fullmatch(r"[a-zA-Z0-9._~+\-]+", part) and part not in (".", "..")
    return "".join("!" + letter.lower() if "A" <= letter <= "Z" else letter for letter in name)


def h1(digest):
    return "h1:" + base64.b64encode(digest.digest()).decode("ascii")


def add_file(digest, name, sha256):
    assert "\n" not in name and "\0" not in name
    digest.update(f"{sha256}  {name}\n".encode("utf-8"))


def locked_inputs(lock_path):
    content = lock_path.read_bytes()
    assert hashlib.sha256(content).hexdigest() == LOCK_SHA
    versions = {}
    for row in content.decode("utf-8").splitlines():
        module, version, expected = row.split()
        kind = "mod" if version.endswith("/go.mod") else "zip"
        checksums = versions.setdefault((module, version.removesuffix("/go.mod")), {})
        assert kind not in checksums
        assert expected.startswith("h1:") and len(base64.b64decode(expected[3:], validate=True)) == 32
        checksums[kind] = expected
    assert len(versions) == 332 and sum("zip" in checksums for checksums in versions.values()) == 245
    for (module, version), checksums in sorted(versions.items()):
        kinds = ["mod", "info"] + (["zip"] if "zip" in checksums else [])
        for kind in kinds:
            name = f"{escape(module)}/@v/{escape(version)}.{kind}"
            yield module, version, kind, checksums.get(kind), name


def response_for(name):
    opener = urllib.request.build_opener(NoRedirect)

    def open_url(url):
        return opener.open(urllib.request.Request(url, headers={"Accept-Encoding": "identity"}), timeout=60)

    try:
        return open_url(PROXY + name)
    except urllib.error.HTTPError as error:
        assert error.code in (302, 303, 307, 308)
        final = error.headers["Location"]
        error.close()
        url = urllib.parse.urlsplit(final)
        assert url.scheme == "https" and url.hostname == "storage.googleapis.com" and url.port is None
        assert url.username is None and url.password is None and url.path.startswith("/proxy-golang-org-prod/")
        return open_url(final)


class Stage:
    def __init__(self, root):
        self.root = root
        self.bytes = 0
        self.unpacked = 0
        self.count = threading.Lock()
        self.stop = threading.Event()
        self.deadline = time.monotonic() + 480

    def zip_hash(self, path, prefix):
        digest = hashlib.sha256()
        with zipfile.ZipFile(path) as archive:
            members = archive.infolist()
            assert 0 < len(members) <= MAX_MEMBER_COUNT
            assert len({member.filename for member in members}) == len(members)
            unpacked = sum(member.file_size for member in members)
            assert unpacked <= 512 * 1024**2
            with self.count:
                self.unpacked += unpacked
                assert self.unpacked <= MAX_UNPACKED
            for member in sorted(members, key=lambda item: item.filename.encode("utf-8")):
                assert member.filename.startswith(prefix) and not member.flag_bits & 1
                with archive.open(member) as body:
                    add_file(digest, member.filename, hashlib.file_digest(body, "sha256").hexdigest())
        return h1(digest)

    def fetch(self, row):
        module, version, kind, expected, name = row
        assert not self.stop.is_set() and time.monotonic() < self.deadline
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        assert path.parent.resolve() == path.parent and path.is_relative_to(self.root)
        written = 0
        raw_sha = hashlib.sha256()
        with response_for(name) as response:
            assert response.status == 200
            expected_size = int(response.headers["Content-Length"])
            assert 0 < expected_size <= FILE_LIMIT[kind]
            with path.open("xb") as target:
                while data := response.read(256 * 1024):
                    assert not self.stop.is_set() and time.monotonic() < self.deadline
                    written += len(data)
                    with self.count:
                        self.bytes += len(data)
                        assert self.bytes <= MAX_BYTES
                    assert written <= expected_size
                    raw_sha.update(data)
                    target.write(data)
                target.flush()
                os.fsync(target.fileno())
        assert written == expected_size
        with path.open("rb") as held:
            before = os.fstat(held.fileno())
            assert before.st_nlink == 1 and before.st_size == written and path.resolve() == path
            assert hashlib.file_digest(held, "sha256").hexdigest() == raw_sha.hexdigest()
            named = path.stat(follow_symlinks=False)
            assert (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns) == (
                named.st_dev, named.st_ino, named.st_size, named.st_mtime_ns
            )
        if kind == "zip":
            assert self.zip_hash(path, f"{module}@{version}/") == expected
        elif kind == "mod":
            digest = hashlib.sha256()
            add_file(digest, "go.mod", raw_sha.hexdigest())
            assert h1(digest) == expected
        else:
            assert json.loads(path.read_bytes())["Version"] == version
        return {"name": name, "bytes": written, "sha256": raw_sha.hexdigest(), "h1": expected}


def main():
    if not __debug__:
        raise SystemExit("Pinned input validation requires Python assertions.")
    lock_path, root = map(Path, sys.argv[1:])
    assert root.is_absolute() and root.parent.resolve() == root.parent
    rows = list(locked_inputs(lock_path))
    assert len(rows) == 909 and len({row[-1].casefold() for row in rows}) == 909
    root.mkdir()
    stage = Stage(root)
    results = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        pending = {pool.submit(stage.fetch, row): row[-1] for row in rows}
        for task in concurrent.futures.as_completed(pending):
            try:
                results.append(task.result())
            except Exception as error:
                stage.stop.set()
                for ticket in pending:
                    ticket.cancel()
                raise SystemExit(f"Pinned proxy intake failed at {pending[task]} ({type(error).__name__})") from None
    assert stage.bytes == EXPECTED_BYTES and sum(row["h1"] is not None for row in results) == 577
    manifest = json.dumps(sorted(results, key=lambda row: row["name"]), sort_keys=True).encode("utf-8") + b"\n"
    receipt_sha = hashlib.sha256(manifest).hexdigest()
    assert receipt_sha == RAW_RECEIPT_SHA, "Raw proxy inputs differ from the retained manifest."
    with (root.parent / "proxy-receipt.json").open("xb") as target:
        target.write(manifest)
    print(f"Locked proxy verified: 909 files, 577 content checksums, {stage.bytes} bytes")
    print(f"Proxy receipt SHA-256: {receipt_sha}")


if __name__ == "__main__":
    main()
