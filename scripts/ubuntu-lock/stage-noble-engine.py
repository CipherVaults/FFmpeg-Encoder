"""Fetch and seal the reviewed source inputs before the offline build starts."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib
import importlib.util
import re
import shutil
import subprocess
import sys
import tarfile
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("toolchain", HERE / "stage-noble-toolchain.py")
assert spec and spec.loader
toolchain = importlib.util.module_from_spec(spec)
spec.loader.exec_module(toolchain)

FFMPEG = (
    ("ffmpeg-9.0.2.tar.xz", 12040788, "8c3850283eb25fa026482078a04051e0be17347b09ef81a0849bec15a96e002e"),
    ("ffmpeg-9.0.2.tar.xz.asc", 520, "d617fd94ea354dadd2a8bb16243d37c44e1e9729b06b6ad58fe30bfb0fa943f2"),
    ("ffmpeg-devel.asc", 1709, "397b3becedcd5a98769967ff1ff8501ddc89f8368b8f766e4701377d7dbaabe5"),
)
SIGNER = "FCF986EA15E6E293A5644F10B4322F04D67658D8"
NUMA_RELEASE = ("numactl-2.0.19.tar.gz", 450856,
                "f2672a0381cb59196e9c246bf8bcc43d5568bc457700a697f1a1df762b9af884")
NUMA_RELEASE_URL = f"https://github.com/numactl/numactl/releases/download/v2.0.19/{NUMA_RELEASE[0]}"
DEBIAN = {
    "x/x264": (
        ("x264_0.164.3108+git31e19f9.orig.tar.gz", 954789, "41606cb8e788a7f8c4514290646d4ba5c7bc68d9e1ccd1a73f446a90546913eb"),
        ("x264_0.164.3108+git31e19f9-2.debian.tar.xz", 24600, "35afd5e6896432acc7ed675eb077f71f37d92d748c41652f19470c18403fcb58"),
        ("x264_0.164.3108+git31e19f9-2.dsc", 1758, "323a100cb9942a7a9030e335d77980b1da77947c54778083dc31d99d0fd7b888"),
    ),
    "x/x265": (
        ("x265_4.1.orig.tar.xz", 1113508, "85abb8a850000bf693947459c42a666a3ecd6de10a2ac6b3c6647554b14d3270"),
        ("x265_4.1-2.debian.tar.xz", 13920, "05daa2bd9395f3e5cc6eed64aa47c044856b38a3dab12cd59008d60ec9f8c3cb"),
        ("x265_4.1-2.dsc", 1695, "eaa5b43fbc4b6878a0d18751e6e0d8d087b416b2a11c8f1671659b4f8502cb31"),
    ),
    "n/numactl": (
        ("numactl_2.0.19.orig.tar.gz", 218333, "8b84ffdebfa0d730fb2fc71bb7ec96bb2d38bf76fb67246fde416a68e04125e4"),
        ("numactl_2.0.19-1.debian.tar.xz", 7340, "93b4e00d8b7b1e465d931b29e65d220fadd84ac76431437307ecd075277355d3"),
        ("numactl_2.0.19-1.dsc", 1967, "b56e7893fc7da5374946f3767518e8d7b3707e0487a4d92fb76d672a988921e2"),
    ),
    "d/dav1d": (
        ("dav1d_1.5.1.orig.tar.xz", 1020760, "401813f1f89fa8fd4295805aa5284d9aed9bc7fc1fdbe554af4292f64cbabe21"),
        ("dav1d_1.5.1-1.debian.tar.xz", 8468, "41f758fda3a2d9860691cae422365bae656060f42c9a5375f7ac4124005f4e7e"),
        ("dav1d_1.5.1-1.dsc", 2290, "a418ee8fdc8003feee1ba19391eac250e3ef03106c995c8e25b8a42b56de18cf"),
        ("dav1d_1.5.1.orig.tar.xz.asc", 195, "4cad1d03a19a717562c2c80c1df195b629e43898cd1af19296958847f6212554"),
    ),
    "s/svt-av1": (
        ("svt-av1_2.3.0+dfsg.orig.tar.xz", 9017580, "815e88cc539c41b8ebd1a6f362f82ab510147635fc6c3edfa35edcfbed302cd8"),
        ("svt-av1_2.3.0+dfsg-1.debian.tar.xz", 7424, "40054958d7135b2da4de632e7c87b691b2cdf2a6b8e6d3a4e60eab345fdb448a"),
        ("svt-av1_2.3.0+dfsg-1.dsc", 2093, "c113f4882ebc41220cd5cfe676834326e1f7ab8a6132026821c5079ffe751301"),
    ),
}
PATCHES = {
    "x/x264": (
        ("0001-properly_detect_x32.patch", "f83462e35f5aec96df1bfb65c4ad6fa31e54c3fb9f87fa912da30e4509379a77"),
        ("0002-ppc-Fix-incompatible-pointer-type-errors.patch", "cc48e2f24171beccc4427609169583fd10ca5ac3ea6b4e0745c86122bf44e359"),
    ),
    "x/x265": (
        ("0001-Fix-arm-flags.patch", "d09706e12b20c23c8e6ba748ef1d34aa9dcfb09ab6d4c5e45828703d47818249"),
        ("0002-Detect-x32-handle-as-non-x86-and-no-ASM-for-now-but-.patch", "49e8498f3cc5e510631f0eee6911eab954a833cda9bef4ed3913408489a0b74a"),
        ("0003-Drop-dlopen-code-path-that-will-never-be-hit.patch", "aea3ced8490c147e223073d114aff94df2471851934c5cd70113a0682b982214"),
        ("0004-Do-not-build-with-assembly-support-on-arm.patch", "ecfce85ae3702c624e1c9cf4ec1043260d98883e351224994f016fd0a3543521"),
    ),
}



class ReleaseRedirect(HTTPRedirectHandler):
    max_redirections = 1

    def redirect_request(self, request, fp, code, message, headers, url):
        target = urlsplit(url)
        assert request.full_url == NUMA_RELEASE_URL
        assert target.scheme == "https" and target.netloc in {
            "release-assets.githubusercontent.com", "objects.githubusercontent.com",
        }
        return super().redirect_request(request, fp, code, message, headers, url)


def verify_numa_distribution(stage):
    name, size, digest = NUMA_RELEASE
    opener = build_opener(ReleaseRedirect())
    with opener.open(NUMA_RELEASE_URL, timeout=35) as response:
        data = response.read(size + 1)
        assert response.status == 200
    assert len(data) == size and hashlib.sha256(data).hexdigest() == digest
    distribution = stage / name
    with distribution.open("xb") as file:
        file.write(data)
    verify_original(distribution)

    def source_hashes(path):
        with tarfile.open(path, "r:gz") as file:
            return {member.name.partition("/")[2]: hashlib.sha256(file.extractfile(member).read()).digest()
                    for member in file if member.isreg()}

    debian = source_hashes(stage / DEBIAN["n/numactl"][0][0])
    release = source_hashes(distribution)
    overlap = debian.keys() & release.keys()
    assert len(overlap) == 74
    # The generated configure differs between the snapshot and release tar.
    assert {name for name in overlap if debian[name] != release[name]} == {"configure"}
    assert {"configure", "Makefile.in", "config.h.in", "build-aux/ltmain.sh"} <= release.keys()
    print("Verified the upstream NUMA release distribution and 73 common source files", flush=True)

def verify_ffmpeg(stage):
    home = stage.parent / "ffmpeg-gpg"
    home.mkdir(mode=0o700)
    keyring = home / "ffmpeg.gpg"
    subprocess.run(
        ["/usr/bin/gpg", "--homedir", home, "--no-options", "--batch", "--dearmor",
         "--output", keyring, stage / FFMPEG[2][0]], check=True, timeout=15,
    )
    result = subprocess.run(
        ["/usr/bin/gpgv", "--homedir", home, "--keyring", keyring, "--status-fd", "1",
         stage / FFMPEG[1][0], stage / FFMPEG[0][0]], capture_output=True, check=True, timeout=15,
    )
    statuses = [line.split() for line in result.stdout.decode("ascii").splitlines()
                if line.startswith("[GNUPG:] ")]
    valid = [row for row in statuses if row[1] == "VALIDSIG"]
    assert len(valid) == 1 and valid[0][2] == SIGNER == valid[0][-1], valid
    bad = {"BADSIG", "ERRSIG", "REVKEYSIG", "EXPKEYSIG", "EXPSIG", "NO_PUBKEY"}
    assert not any(row[1] in bad for row in statuses), statuses
    print(f"Verified detached FFmpeg source signature {SIGNER}", flush=True)


def verify_debian(stage, pool, files):
    orig, overlay, descriptor, *signatures = files
    dsc = (stage / descriptor[0]).read_text(encoding="utf-8")
    sha_block = re.search(r"^Checksums-Sha256:\r?\n((?: [^\n]+\n)+)", dsc, re.MULTILINE)
    assert sha_block, descriptor
    rows = [tuple(line.split()) for line in sha_block.group(1).splitlines()]
    expected = [(digest, str(size), name) for name, size, digest in (orig, overlay, *signatures)]
    assert sorted(rows) == sorted(expected), descriptor
    package = pool.split("/")[1]
    sealed = stage / package
    sealed.mkdir()
    with tarfile.open(stage / overlay[0], "r:xz") as archive:
        members = archive.getmembers()
        paths = {member.name for member in members}
        assert len(paths) == len(members), overlay
        assert archive.getmember("debian/copyright").isreg(), overlay
        notices = archive.extractfile("debian/copyright")
        assert notices is not None
        (sealed / "debian-copyright").write_bytes(notices.read())
        series = []
        if "debian/patches/series" in paths:
            file = archive.extractfile("debian/patches/series")
            assert file is not None
            series = [line for line in file.read().decode("ascii").splitlines() if line]
        patches = PATCHES.get(pool, ())
        assert series == [name for name, _ in patches], (overlay, series)
        for name, digest in patches:
            path = f"debian/patches/{name}"
            assert archive.getmember(path).isreg(), path
            file = archive.extractfile(path)
            assert file is not None
            data = file.read()
            assert hashlib.sha256(data).hexdigest() == digest, path
            (sealed / name).write_bytes(data)
    if series:
        (sealed / "series").write_text("\n".join(series) + "\n", encoding="ascii")


def verify_original(archive):
    # All build inputs are locked. Also enforce one source root, with no
    # special nodes or links escaping that root, before tar runs offline.
    with tarfile.open(archive, "r:*") as file:
        members = {}
        first = None
        for member in file:
            name = toolchain.clean_name(member.name)
            if name == ".":
                assert member.isdir(), name
                continue
            root = name.split("/")[0]
            if first is None:
                first = root
            assert root == first and name not in members, (archive, name)
            assert member.isdir() or member.isreg() or member.issym() or member.islnk(), name
            if member.issym():
                assert not member.linkname.startswith("/"), name
                # Rebase to a sentinel beneath the one stripped component.
                toolchain.link_inside(member, name.removeprefix(f"{first}/"))
            if member.islnk():
                target = toolchain.clean_name(member.linkname)
                assert target in members and members[target].isreg(), name
            members[name] = member
        assert first and len(members) > 1 and members[first].isdir(), archive
        assert all(all(members.get("/".join(name.split("/")[:k])) is None
                       or members["/".join(name.split("/")[:k])].isdir()
                       for k in range(1, len(name.split("/")))) for name in members), archive


def main(stage):
    stage.mkdir(mode=0o700)
    sources = []
    for name, size, digest in FFMPEG:
        base = "https://ffmpeg.org" if name == FFMPEG[2][0] else "https://ffmpeg.org/releases"
        sources.append((f"{base}/{name}", stage / name, size, digest))
    for pool, files in DEBIAN.items():
        for name, size, digest in files:
            url_name = name.replace("+", "%2B")
            sources.append((f"https://deb.debian.org/debian/pool/main/{pool}/{url_name}",
                            stage / name, size, digest))
    with ThreadPoolExecutor(max_workers=6) as pool:
        for job in [pool.submit(toolchain.fetch, *source) for source in sources]:
            job.result()
    verify_ffmpeg(stage)
    for pool, files in DEBIAN.items():
        verify_debian(stage, pool, files)
    for _, path, _, _ in sources:
        if path.name == FFMPEG[0][0] or (".orig.tar." in path.name and not path.name.endswith(".asc")):
            verify_original(path)
    verify_numa_distribution(stage)
    shutil.copyfile(HERE.parent / "noble-x265-archive-version.patch",
                    stage / "x265" / "archive-version.patch")
    manifest = stage / "sources.sha256"
    with manifest.open("x", encoding="ascii", newline="\n") as file:
        for path in sorted(stage.rglob("*")):
            if path.is_file() and path != manifest:
                digest = hashlib.sha256(path.read_bytes()).hexdigest()
                file.write(f"{digest}  {path.relative_to(stage).as_posix()}\n")
    print(f"Verified {len(sources) + 1} pinned upstream inputs and ordered patches", flush=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
