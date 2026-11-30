"""Stage the exact signed Noble inputs for disposable toolchain provisioning."""
from concurrent.futures import ThreadPoolExecutor
import importlib.util
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tarfile
import time
import urllib.error
import urllib.request

import base_inventory

LOCK_SHA = "4e241b6bb334dff55096ada2db98f39742500ad0a84d61745d0bd04bb42ae829"
IMAGE = "ubuntu-base-24.04.5-base-amd64.tar.gz"
BASE = "https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release"
IMAGE_SIGNER = "843938DF228D22F7B3742BC0D94AA3F0EFE21092"
KEYRING = "https://archive.ubuntu.com/ubuntu/project/ubuntu-archive-keyring.gpg"
HERE = Path(__file__).resolve().parent

spec = importlib.util.spec_from_file_location("noble_resolver", HERE / "resolve-hosted-noble.py")
assert spec and spec.loader
noble = importlib.util.module_from_spec(spec)
spec.loader.exec_module(noble)


def fetch(url, path, size, digest):
    opener = urllib.request.build_opener(noble.signed_index.NoRedirect)
    request = urllib.request.Request(url, headers={"User-Agent": "FFmpegEncoder-Noble-Staging/1.0"})
    with opener.open(request, timeout=35) as response:
        data = response.read(size + 1)
        assert response.url == url and response.status == 200
    assert len(data) == size and noble.resolver.sha(data) == digest
    with path.open("xb") as file:
        file.write(data)


def verify_image(staged, lock):
    keyring = staged / "ubuntu.gpg"
    sums = staged / "SHA256SUMS"
    signature = staged / "SHA256SUMS.gpg"
    fetch(KEYRING, keyring, 3607, noble.KEYRING_SHA)
    fetch(f"{BASE}/SHA256SUMS", sums, 1884,
          "30f23cec3a46679bcf21dbe0c0a0ab51440e9b2f5ac69b3ae1d4a7a71c0ffc69")
    fetch(f"{BASE}/SHA256SUMS.gpg", signature, 833,
          "5164e25bab9ff0467fc83415c8f759bb79cbd4e0264b9a11f49ff1e6a10a4c1f")
    home = staged / "image-gpg"
    home.mkdir(mode=0o700)
    checked = subprocess.run(
        ["/usr/bin/gpgv", "--homedir", home, "--keyring", keyring,
         "--status-fd", "1", signature, sums], capture_output=True, check=True, timeout=15,
    )
    statuses = [line.split() for line in checked.stdout.decode("ascii").splitlines()
                if line.startswith("[GNUPG:] ")]
    valid = [row for row in statuses if row[1] == "VALIDSIG"]
    bad = {"BADSIG", "ERRSIG", "REVKEYSIG", "EXPKEYSIG", "EXPSIG", "NO_PUBKEY"}
    assert len(valid) == 1 and valid[0][2] == IMAGE_SIGNER == valid[0][-1]
    assert not any(row[1] in bad for row in statuses)
    matching = [line.split()[0] for line in sums.read_text().splitlines()
                if line.split()[-1].lstrip("*") == IMAGE]
    assert matching == [lock["baseArchiveSha256"]] == [noble.BASE_IMAGE_SHA]
    archive = staged / IMAGE
    fetch(f"{BASE}/{IMAGE}", archive, 30028293, matching[0])
    paragraphs = base_inventory.load_paragraphs(HERE / "resolver.py")
    inventory, status = base_inventory.inspect_unverified(
        archive, {"bytes": 30028293, "sha256": matching[0]}, paragraphs,
    )
    assert inventory["statusSha256"] == lock["baseStatusSha256"] == noble.STATUS_SHA
    assert len(inventory["packages"]) == 91
    return archive, status, keyring


def clean_name(name):
    if name in {".", "./"}:
        return "."
    raw = name.removeprefix("./").rstrip("/")
    assert raw and not raw.startswith("/") and "\\" not in raw
    assert all(part not in ("", ".", "..") for part in raw.split("/"))
    return raw


def link_inside(member, name):
    target = member.linkname
    assert target and "\\" not in target and not target.startswith("//")
    resolved = [] if target.startswith("/") else name.split("/")[:-1]
    for part in target.split("/"):
        if part == "..":
            assert resolved, "Rootfs link crosses the root boundary"
            resolved.pop()
        elif part not in ("", "."):
            resolved.append(part)


def verify_root_layout(archive):
    members = {}
    with tarfile.open(archive, mode="r:gz") as file:
        for member in file:
            name = clean_name(member.name)
            assert name not in members and 0 <= member.uid <= 65535 and 0 <= member.gid <= 65535
            assert member.isdir() or member.isreg() or member.issym() or member.islnk()
            assert set(member.pax_headers) <= {"atime", "ctime", "mtime"}
            if member.issym():
                link_inside(member, name)
            elif member.islnk():
                target = clean_name(member.linkname)
                assert target in members and members[target].isreg()
            members[name] = member
    for name in members:
        for parent in PurePosixPath(name).parents:
            if str(parent) in members:
                assert members[str(parent)].isdir(), "Rootfs member would traverse a link"
    for name in ("dev", "proc", "sys", "run", "opt"):
        assert members[name].isdir()
        children = {item for item in members if item.startswith(name + "/")}
        assert children == ({"run/lock"} if name == "run" else set()), f"Unexpected entry beneath {name}"
    assert members["run/lock"].isdir()
    assert len(members) == 3416
    print("Verified 3,416 rootfs entries, with root-confined links and no special files", flush=True)


def provision_inputs(staged, lock, status, keyring):
    baseline = noble.resolver.baseline(noble.resolver.paragraphs(status.decode("utf-8")))
    installed = {name: [value["Version"], value["Architecture"]] for name, value in baseline.items()}
    rows = lock["packages"]
    old = lock["baseReplacements"]
    assert len(rows) == len({row[0] for row in rows}) == 104
    assert sum(row[4] for row in rows) == 122798260
    assert len(old) == 4 and set(installed).intersection(row[0] for row in rows) == set(old)
    assert all(installed[name] == version for name, version in old.items())
    assert lock["roots"] == noble.resolver.ROOTS
    end = time.monotonic() + 240
    noble.make_mirror(staged, keyring, end)
    checks = []
    replay = []
    for name, version, arch, filename, length, sha in rows:
        assert re.fullmatch(r"[a-z0-9][a-z0-9+.-]+", name) and arch in noble.ALLOWED_ARCH
        assert re.fullmatch(r"[0-9][A-Za-z0-9.+:~\-]*", version)
        assert re.fullmatch(r"pool/[A-Za-z0-9+._~/-]+\.deb", filename)
        assert all(part not in ("", ".", "..") for part in filename.split("/"))
        assert re.fullmatch(r"[a-f0-9]{64}", sha)
        checks.append(f"{sha}  mirror/{filename}\n")
        replay.append(f"{name}\t{version}\t{arch}\n")
        installed[name] = [version, arch]
        (staged / "mirror" / filename).parent.mkdir(parents=True, exist_ok=True)
    assert len(installed) == 191

    def download(entry):
        _, _, _, filename, length, sha = entry
        # A package's exact content is pinned by the lock and signed snapshot.
        # The archive can deliver those same bytes without snapshot pool traffic.
        try:
            noble.download(filename, staged / "mirror" / filename, length, sha, end, from_archive=True)
        except urllib.error.HTTPError as error:
            if error.code not in (404, 410):
                raise
            error.close()
            noble.download(filename, staged / "mirror" / filename, length, sha, end)

    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(download, rows))
    plans = {
        "archives.sha256": "".join(checks),
        "transaction.tsv": "".join(sorted(replay)),
        "installed.tsv": "".join(f"{name}\t{version}\t{arch}\tinstall ok installed\n"
                                 for name, (version, arch) in sorted(installed.items())),
        "roots.txt": "".join(name + "\n" for name in lock["roots"]),
        "base.status.sha256": lock["baseStatusSha256"] + "  /var/lib/dpkg/status\n",
    }
    for name, content in plans.items():
        with (staged / name).open("x", encoding="ascii") as file:
            file.write(content)
    print("Staged and checked 104 locked Ubuntu package archives (122,798,260 bytes)", flush=True)


def main():
    assert sys.flags.optimize == 0 and len(sys.argv) == 2
    staged = Path(sys.argv[1]).resolve(strict=True)
    assert staged.is_dir() and not list(staged.iterdir())
    data = (HERE / "noble-provisioning-lock.json").read_bytes()
    assert noble.resolver.sha(data) == LOCK_SHA
    lock = json.loads(data)
    assert lock["schema"] == "regular-noble-toolchain-provisioning/v1"
    assert lock["snapshot"] == noble.SNAPSHOT and lock["metadataLockSha256"] == (
        "594c691b315f524d95890623d9b330be3338cc5ed8d593d218297d3f749e171b"
    )
    archive, status, keyring = verify_image(staged, lock)
    verify_root_layout(archive)
    provision_inputs(staged, lock, status, keyring)


if __name__ == "__main__":
    main()
