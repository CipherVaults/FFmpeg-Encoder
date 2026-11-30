"""Resolve the regular Linux build toolchain against one signed Ubuntu snapshot.

Run unprivileged on the integration workflow. APT consumes a local metadata
mirror and the exact status member of the verified Ubuntu Base image.
"""
import base64
import hashlib
import io
import json
import os
import pathlib
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
import zlib

import apt_pkg

import resolver
import signed_index

SNAPSHOT = "20261129T020000Z"
URL = f"https://snapshot.ubuntu.com/ubuntu/{SNAPSHOT}"
ARCHIVE = "https://archive.ubuntu.com/ubuntu"
SIGNER = "F6ECB3762474EDA9D21B7022871920D1991BC93C"
KEYRING_SHA = "80a36b0a6de2f69f49d2df75ef473ccde121e9e190b9ea01d20a4f63778d5c31"
BASE_IMAGE_SHA = "e77b6f10c2590cef872b33ee9f635a0e3fd1f57fb074c0e52b5c7f56147a0c86"
STATUS_SHA = "5579ea756917a8f07dcc675f85ae1073db61977f1d91353e617f9acdab4a7340"
RELEASES = {
    "noble": (255850, "cdb2f31d809f589719a53c6ad15f255b27569c4059542ada282aaa21b8e164b0"),
    "noble-updates": (126125, "9cbda1d9f46930f08664421bf29ef4b9fa79fed0e6db6fe46c4ab4b067e6b322"),
    "noble-security": (126127, "a83c54bdbd784a0914b6cc94236c0a0a991cbbf2f3463d204a6d0dd57934cedf"),
}
ALLOWED_ARCH = {"amd64", "all"}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def download(relative, destination, size, sha, end, *, from_archive=False):
    require(0 < size <= 64 * 2**20, "Snapshot object exceeds the input bound")
    opener = urllib.request.build_opener(signed_index.NoRedirect)
    origin = ARCHIVE if from_archive else URL
    url = f"{origin}/{relative}"
    request = urllib.request.Request(url, headers={"User-Agent": "FFmpegEncoder-Noble-Staging/1.0"})
    for attempt in range(3):
        remaining = end - time.monotonic()
        require(remaining > 0, f"Ubuntu input deadline exceeded before {relative}")
        try:
            response = opener.open(request, timeout=min(20, remaining))
            break
        except (urllib.error.URLError, TimeoutError) as error:
            if isinstance(error, urllib.error.HTTPError):
                if error.code not in (500, 502, 503, 504):
                    raise
                reason = f"HTTP {error.code}"
                error.close()
            elif isinstance(error, TimeoutError) or isinstance(error.reason, TimeoutError):
                reason = "a response timeout"
            else:
                raise
            delay = 2 * (attempt + 1)
            if attempt == 2 or delay >= end - time.monotonic():
                raise
            print(f"Retrying Ubuntu input {relative} after {reason}", flush=True)
            time.sleep(delay)
    digest = hashlib.sha256()
    count = 0
    with response:
        require(response.status == 200 and response.url == url, "Wrong Ubuntu input")
        require(time.monotonic() < end, f"Ubuntu input deadline exceeded before {relative}")
        socket = response.fp.raw._sock
        with destination.open("xb") as file:
            while not response.isclosed():
                remaining = end - time.monotonic()
                require(remaining > 0, f"Ubuntu input deadline exceeded during {relative}")
                socket.settimeout(min(20, remaining))
                chunk = response.read1(min(64 * 2**10, size + 1 - count))
                require(time.monotonic() < end, f"Ubuntu input deadline exceeded during {relative}")
                if not chunk:
                    break
                count += len(chunk)
                require(count <= size, "Ubuntu input exceeded its byte bound")
                file.write(chunk)
                digest.update(chunk)
    require(time.monotonic() < end, f"Ubuntu input deadline exceeded after {relative}")
    require((count, digest.hexdigest()) == (size, sha), f"Unexpected Ubuntu input {relative}")


def make_mirror(root, keyring, end):
    indexes = []
    gpg_home = root / "gnupg"
    gpg_home.mkdir(mode=0o700)
    for suite, (size, digest) in RELEASES.items():
        release = root / "mirror" / "dists" / suite
        release.mkdir(parents=True)
        manifest = release / "InRelease"
        prefix = f"dists/{suite}"
        download(f"{prefix}/InRelease", manifest, size, digest, end)
        check = subprocess.run(
            ["/usr/bin/gpgv", "--homedir", gpg_home, "--keyring", keyring, "--status-fd", "1", manifest],
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            check=True, timeout=15, env={"PATH": "/usr/bin:/bin", "LC_ALL": "C"},
        )
        statuses = [line.split() for line in check.stdout.decode("ascii").splitlines()
                    if line.startswith("[GNUPG:] ")]
        valid = [line for line in statuses if line[1] == "VALIDSIG"]
        bad = {"BADSIG", "ERRSIG", "REVKEYSIG", "EXPKEYSIG", "EXPSIG", "NO_PUBKEY"}
        require(len(valid) == 1 and valid[0][2] == SIGNER == valid[0][-1]
                and not any(line[1] in bad for line in statuses), f"Wrong release signer for {suite}")
        signed_bytes = manifest.read_bytes()
        require(len(signed_bytes) == size and resolver.sha(signed_bytes) == digest,
                f"Release manifest changed for {suite}")
        checks = signed_index.release_checks(signed_bytes, suite)
        for component in ("main", "universe"):
            relative = f"{component}/binary-amd64/Packages.xz"
            sha, length = checks[relative]
            path = release / relative
            path.parent.mkdir(parents=True)
            download(f"{prefix}/{relative}", path, length, sha, end)
            derived = path.parent / "by-hash" / "SHA256"
            derived.mkdir(parents=True)
            os.link(path, derived / sha)
            indexes.append((path, suite, component, sha, length))
        print(f"Verified signed {suite} and both package indexes", flush=True)
    return indexes


def configure_apt(root, mirror, keyring):
    resolver.config(root)
    local = root / "snapshot.sources"
    local.write_text(
        f"Types: deb\nURIs: file:{mirror}\nSuites: {' '.join(RELEASES)}\n"
        f"Components: main universe\nArchitectures: amd64\nTargets: Packages\n"
        f"PDiffs: no\nSigned-By: {keyring} {SIGNER}\n", encoding="ascii"
    )
    config = root / "apt.conf"
    with config.open("a", encoding="ascii") as file:
        file.write(f'Dir::Etc::sourcelist "{local}";\n'
                   'Dir::Bin::dpkg "/usr/bin/false";\n'
                   '#clear APT::Architectures;\nAPT::Architectures { "amd64"; };\n'
                   'APT::Get::Always-Include-Phased-Updates "true";\n'
                   'Acquire::CompressionTypes::Order { "xz"; };\n')


def version_key(version):
    return version.parent_pkg.name, version.ver_str, version.arch


def get_versions(root, installed, changed, changed_arch):
    os.environ["APT_CONFIG"] = str(root / "apt.conf")
    apt_pkg.init_config()
    require(apt_pkg.config.find_file("Dir::State::status") == str(root / "status"),
            "Solver status path changed")
    require(apt_pkg.config.find_file("Dir::Bin::dpkg") == "/usr/bin/false",
            "Installation sentinel changed")
    apt_pkg.init_system()
    cache = apt_pkg.Cache(None)
    expected = {name: row["Version"] for name, row in installed.items()}
    expected.update({row["package"]: row["version"] for row in changed})
    selected = {}
    for name, value in expected.items():
        choices = [version for version in cache[name].version_list
                   if version.ver_str == value and version.arch in ALLOWED_ARCH]
        require(len(choices) == 1, f"Solver tuple is ambiguous or missing for {name} {value}")
        selected[name] = choices[0]
        architecture = changed_arch[name] if name in changed_arch else installed[name]["Architecture"]
        require(choices[0].arch == architecture, f"Simulated architecture differs for {name}")
    return cache, selected


def dependency_graph(selected, roots):
    pending = list(roots)
    graph = {}
    while pending:
        name = pending.pop()
        if name in graph:
            continue
        version = selected[name]
        groups = []
        hard_types = {apt_pkg.Dependency.TYPE_PREDEPENDS: "Pre-Depends",
                      apt_pkg.Dependency.TYPE_DEPENDS: "Depends"}
        for dependency_groups in version.depends_list.values():
            for alternatives in dependency_groups:
                kind = hard_types.get(alternatives[0].dep_type_enum)
                if kind is None:
                    continue
                targets = {
                    version_key(target) for dep in alternatives for target in dep.all_targets()
                    if target.parent_pkg.name in selected
                    and version_key(target) == version_key(selected[target.parent_pkg.name])
                }
                require(targets, f"Unsatisfied final {kind} for {name} {version.ver_str}")
                groups.append({
                    "kind": kind,
                    "alternatives": [[dep.target_pkg.name, dep.comp_type, dep.target_ver] for dep in alternatives],
                    "providers": sorted(targets),
                })
                pending.extend(target[0] for target in targets)
        graph[name] = groups
    return graph


def bind_archives(indexes, wanted, end):
    result = {}
    for path, suite, component, sha, length in indexes:
        with path.open("rb") as file:
            compressed = file.read(length + 1)
        require(len(compressed) == length and resolver.sha(compressed) == sha,
                f"Mirror changed for {suite}/{component}")
        seen = set()
        expanded = 0
        wanted_packages = {key[0].encode("ascii") for key in wanted}
        def check_time(deadline):
            require(time.monotonic() < deadline, "Package index deadline exceeded")
        data, streams = signed_index.decode_index(compressed, end, check_time)
        print(f"Read {suite}/{component} index with {streams} XZ streams", flush=True)
        with io.BytesIO(data) as stream:
            while first := stream.readline(2**20):
                require(first.endswith(b"\n"), "Invalid Packages record")
                block = bytearray(first)
                while block[-2:] != b"\n\n":
                    line = stream.readline(2**20)
                    if not line:
                        break
                    block.extend(line)
                    require(len(block) < 2**20, "Packages stanza exceeds its bound")
                expanded += len(block)
                require(expanded <= 256 * 2**20 and time.monotonic() < end, "Packages index exceeds its bound")
                package = re.search(rb"^Package:[ \t]+([a-z0-9][a-z0-9+.-]+)[ \t]*$", block, re.MULTILINE)
                if package is None or package[1] not in wanted_packages:
                    continue
                [row] = resolver.paragraphs(block.decode("utf-8"))
                key = (row.get("Package"), row.get("Version"), row.get("Architecture"))
                if key not in wanted:
                    continue
                require(key not in seen, f"Duplicate indexed tuple {key}")
                seen.add(key)
                filename, size_text, payload = (row[k] for k in ("Filename", "Size", "SHA256"))
                source = row.get("Source", key[0])
                require(re.fullmatch(r"pool/[A-Za-z0-9+._~/-]+", filename)
                        and all(part not in ("", ".", "..") for part in filename.split("/"))
                        and re.fullmatch(r"[1-9][0-9]{0,18}", size_text)
                        and re.fullmatch(r"[a-f0-9]{64}", payload)
                        and re.fullmatch(r"[a-z0-9][a-z0-9+.-]*(?: \([0-9][A-Za-z0-9.+:~\-]*\))?", source),
                        f"Invalid archive identity for {key}")
                archive = [filename, int(size_text), payload, source]
                bound = result.setdefault(key, {"archive": archive, "origins": []})
                require(bound["archive"] == archive, f"Conflicting signed archive identities for {key}")
                bound["origins"].append([suite, component, sha])
    return result


def main():
    require(sys.flags.optimize == 0 and os.getuid() != 0, "Use ordinary unprivileged Python")
    require(len(sys.argv) == 2, "Expected the verified scratch directory")
    scratch = pathlib.Path(sys.argv[1]).resolve(strict=True)
    require(scratch.parent == pathlib.Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
            and scratch.name.startswith("ffmpeg-noble."), "Wrong owned scratch root")
    end = time.monotonic() + 240
    keyring = scratch / "ubuntu.gpg"
    require(resolver.sha(keyring.read_bytes()) == KEYRING_SHA, "Archive keyring mismatch")
    root = scratch / "solver"
    root.mkdir(mode=0o700)
    status = (scratch / "base.status").read_bytes()
    require(resolver.sha(status) == STATUS_SHA and len(status) == 86835, "Base status mismatch")
    installed = resolver.baseline(resolver.paragraphs(status.decode("utf-8")))
    require(len(installed) == 91 and all(row["Status"] == "install ok installed"
                                        for row in installed.values()), "Base tuples changed")
    (root / "status").write_bytes(status)

    indexes = make_mirror(root, keyring, end)
    configure_apt(root, root / "mirror", keyring)
    try:
        resolver.run(["/usr/bin/apt-get", "update", "--error-on=any"], root, end)
    except resolver.ChildFailure as error:
        print("APT update observations", getattr(error, "metadataUpdateObservation", {}), flush=True)
        raise
    output, _ = resolver.run(["/usr/bin/apt-get", "indextargets"], root, end)
    targets = resolver.paragraphs(output.decode("utf-8"))
    expected_targets = {(suite, f"{component}/binary-amd64/Packages")
                        for suite in RELEASES for component in ("main", "universe")}
    actual_targets = {(row.get("Release"), row.get("MetaKey")) for row in targets}
    require(len(targets) == len(expected_targets) and actual_targets == expected_targets,
            f"Unexpected APT index target set {sorted(str(pair) for pair in actual_targets)}")
    require(all(pathlib.Path(row["Filename"]).parent == root / "lists"
                and row.get("URI", "").startswith(f"file:{root / 'mirror'}/")
                and row.get("Trusted") == "yes" and row.get("Codename") == "noble"
                and row.get("Created-By") == "Packages" for row in targets),
            "APT index provenance mismatch")
    roots = resolver.ROOTS
    argv = ["/usr/bin/apt-get", "--simulate", "--no-install-recommends", "--no-remove", "install", *roots]
    simulation, _ = resolver.run(argv, root, end)
    repeated, _ = resolver.run(argv, root, end)
    require(simulation == repeated, "Solver replay differs for identical signed inputs")
    require((root / "status").read_bytes() == status, "Simulation changed installed state")
    upgrades = []
    options = {}
    changed = resolver._transaction(simulation.decode("utf-8"), installed, options, review_changes=upgrades)
    require(all(row["priorMatchesBaseline"] and row["architectureMatchesBaseline"] for row in upgrades),
            "Installed change does not match the signed base tuple")
    changed_names = {row["package"] for row in changed}
    changed_arch = {}
    for line in simulation.decode("utf-8").splitlines():
        if line.startswith("Inst "):
            name = line.split()[1].partition(":")[0]
            match = re.search(r" \[(amd64|all)\]\)(?: \[|$)", line)
            require(match and name not in changed_arch, f"Missing simulated architecture for {name}")
            changed_arch[name] = match[1]
    require(set(changed_arch) == changed_names, "Simulated architecture roster changed")
    print(f"Simulated {len(changed)} package changes against the 91-package base", flush=True)

    apt_cache, selected = get_versions(root, installed, changed, changed_arch)
    essentials = {name for name, row in installed.items() if row.get("Essential") == "yes"}
    graph = dependency_graph(selected, set(roots) | essentials | changed_names)
    wanted = {version_key(selected[name]) for name in graph}
    origins = bind_archives(indexes, wanted, end)
    del apt_cache
    require(all(version_key(selected[name]) in origins for name in changed_names),
            "Changed tuple missing exact authenticated archive")

    entries = []
    for name in sorted(graph):
        key = version_key(selected[name])
        entry = {"tuple": key, "selectedBySimulation": name in changed_names, "dependencies": graph[name]}
        if name not in changed_names:
            entry["base"] = {"archiveSha256": BASE_IMAGE_SHA, "statusSha256": STATUS_SHA}
        if key in origins:
            entry.update(origins[key])
        entries.append(entry)
    data = json.dumps({
        "schema": "regular-linux-noble-toolchain/v1", "ready": False, "snapshot": SNAPSHOT, "releases": RELEASES,
        "baseArchiveSha256": BASE_IMAGE_SHA, "baseStatusSha256": STATUS_SHA,
        "roots": roots, "essentialSeeds": sorted(essentials),
        "solverSha256": resolver.sha(pathlib.Path("/usr/bin/apt-get").read_bytes()),
        "simulationSha256": resolver.sha(simulation), "installedChanges": upgrades, "tuples": entries,
    }, sort_keys=True, separators=(",", ":")).encode("utf-8")
    require((root / "status").read_bytes() == status, "Metadata inspection changed installed state")
    print(f"Toolchain graph {len(graph)} reachable tuples, {len(changed)} simulated changes, {len(upgrades)} base changes")
    print(f"NOBLE_LOCK_SHA256 {resolver.sha(data)}")
    encoded = base64.b64encode(zlib.compress(data)).decode("ascii")
    for index in range(0, len(encoded), 2048):
        print(f"NOBLE_LOCK_PART {index // 2048:03d} {encoded[index:index+2048]}")


if __name__ == "__main__":
    main()
