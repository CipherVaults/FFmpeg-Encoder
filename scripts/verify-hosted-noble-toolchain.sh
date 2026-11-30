#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C

base_image=ubuntu-base-24.04.5-base-amd64.tar.gz
base_sha=e77b6f10c2590cef872b33ee9f635a0e3fd1f57fb074c0e52b5c7f56147a0c86
input=/opt/noble-input
guard=/opt/verify-toolchain.sh
engine_builder=/opt/build-engine.sh

verify_isolation() {
  local outside_net=$1 outside_pid=$2 socket_path=$3 interfaces
  test "$(readlink /proc/self/ns/net)" != "$outside_net"
  test "$(readlink /proc/self/ns/pid)" != "$outside_pid"
  test "$$" -eq 1
  interfaces=$(awk -F: 'NR>2 {gsub(/ /,"",$1);print $1}' /proc/net/dev)
  test "$interfaces" = lo
  test -z "$(awk 'NR>1 && $2=="00000000" {print $1}' /proc/net/route)"
  [[ ! -e "$socket_path" && ! -S "$socket_path" ]]
  test ! -e /.previous-root
  test "$(awk '{print $5}' /proc/self/mountinfo | sort)" = $'/\n/dev\n/proc\n/run'
  grep -q '^NoNewPrivs:[[:space:]]*1$' /proc/self/status
  # Only chown, DAC override, fowner, fsetid, kill, setgid and setuid remain.
  test "$(awk '/^CapEff:/{print $2}' /proc/self/status)" = 00000000000000fb
  test "$(awk '/^CapBnd:/{print $2}' /proc/self/status)" = 00000000000000fb
  if (exec 9<>/dev/tcp/192.0.2.1/443) 2>/tmp/route-refusal; then
    printf '%s\n' 'Outbound TCP unexpectedly opened.' >&2
    return 1
  fi
  grep -Eq 'Network is unreachable|No route to host' /tmp/route-refusal
  printf '%s\n' 'Verified private filesystem and socket path, PID and offline network.'
}

verify_compiler() {
  test "$(id -u)" = 65534
  test "$(awk '/^Cap(Eff|Prm|Inh|Amb):/ && $2=="0000000000000000" {n++} END {print n+0}' /proc/self/status)" -eq 4
  cd /work
  cat > hello.c <<'C'
#include <stdlib.h>
int main(int argc, char **argv) {
    return argc == 2 && strtol(argv[1], NULL, 10) == 42 ? EXIT_SUCCESS : EXIT_FAILURE;
}
C
  cat > hello.cc <<'CPP'
#include <iostream>
#include <vector>
int main() {
    const std::vector<int> values{17, 25};
    std::cout << values[0] + values[1] << '\n';
}
CPP
  /usr/bin/gcc -O2 -Wall -Wextra -Werror hello.c -o hello-c
  /usr/bin/g++ -O2 -Wall -Wextra -Werror hello.cc -o hello-cxx
  ./hello-c 42
  test "$(./hello-cxx)" = 42
  readelf -h hello-c | grep -F 'Advanced Micro Devices X86-64'
  readelf -h hello-cxx | grep -F 'Advanced Micro Devices X86-64'
  readelf -d hello-c | grep -F '[libc.so.6]'
  readelf -d hello-cxx | grep -F '[libstdc++.so.6]'
  if readelf -d hello-c hello-cxx | grep -Eq '\((RPATH|RUNPATH)\)'; then
    printf '%s\n' 'Unexpected compiler output runtime path.' >&2
    return 1
  fi
  sha256sum hello-c hello-cxx
}

verify_clean_engine() {
  local pair="$input/runtime-pair" capture=/work/clean-runtime role file version name resolved digest
  test "$(id -u)" = 65534
  test "$(awk '/^Cap(Eff|Prm|Inh|Amb):/ && $2=="0000000000000000" {n++} END {print n+0}' /proc/self/status)" -eq 4
  test "$(uname -m)" = x86_64
  grep -Fx 'ID=ubuntu' /etc/os-release
  grep -Fx 'VERSION_ID="24.04"' /etc/os-release
  test ! -e /usr/bin/gcc
  test ! -e /usr/bin/g++
  mkdir -m 0700 "$capture"
  cd "$pair"
  sha256sum --strict --check --quiet pair.sha256
  for role in ffmpeg ffprobe; do
    file="$pair/$role"
    for version in h l d V; do
      readelf "-${version}W" "$file" > "$capture/$role.$version.stdout" 2> "$capture/$role.$version.stderr"
      printf '%s\n' "$?" > "$capture/$role.$version.status"
      test ! -s "$capture/$role.$version.stderr"
    done
    /lib64/ld-linux-x86-64.so.2 --list "$file" > "$capture/$role.loader.stdout" 2> "$capture/$role.loader.stderr"
    printf '%s\n' "$?" > "$capture/$role.loader.status"
    test ! -s "$capture/$role.loader.stderr"
    "$file" -version | sed -n "1{/^$role version 9\.0\.2\([ -]\|$\)/p;}" > "$capture/$role.version"
    test -s "$capture/$role.version"
  done
  for name in libc.so.6 libm.so.6 libmvec.so.1 libgcc_s.so.1 libstdc++.so.6 ld-linux-x86-64.so.2; do
    if [[ "$name" == ld-linux-x86-64.so.2 ]]; then
      file=/lib64/ld-linux-x86-64.so.2
    else
      file=$(awk -v name="$name" '$1==name && $2=="=>" {print $3}' "$capture/ffmpeg.loader.stdout")
      test "$file" = "/lib/x86_64-linux-gnu/$name" || test "$file" = "/usr/lib/x86_64-linux-gnu/$name"
      test "$file" = "$(awk -v name="$name" '$1==name && $2=="=>" {print $3}' "$capture/ffprobe.loader.stdout")"
    fi
    resolved=$(readlink -e "$file")
    test -f "$resolved"
    read -r digest _ < <(sha256sum "$resolved")
    printf '%s\t%s\t%s\t%s\t%s\n' "$name" "$file" "$resolved" "$(stat -c '%s' "$resolved")" "$digest" >> "$capture/libraries.tsv"
  done
  local sample=/work/clean-smoke.mkv
  "$pair/ffmpeg" -nostdin -v error -xerror -f lavfi -i 'testsrc2=size=320x180:rate=24' \
    -frames:v 12 -an -c:v libx264 -preset ultrafast -threads 1 -pix_fmt yuv420p -n "$sample"
  "$pair/ffprobe" -v error -count_frames -select_streams v:0 -show_entries stream=codec_name,pix_fmt,nb_read_frames \
    -of default=noprint_wrappers=1 "$sample" > "$capture/smoke.txt"
  test "$(cat "$capture/smoke.txt")" = $'codec_name=h264\npix_fmt=yuv420p\nnb_read_frames=12'
  "$pair/ffmpeg" -nostdin -v error -xerror -i "$sample" -map 0:v:0 -f null -
  sha256sum --strict --check --quiet pair.sha256
  printf '%s\n' 'NOBLE_CLEAN_ENGINE_SMOKE h264 yuv420p 12'
}

provision_runtime() {
  local package version
  local -a runtime=(libc6=2.39-0ubuntu8.12 libc-bin=2.39-0ubuntu8.12
    libgcc-s1=14.2.0-4ubuntu2~24.04.1 libstdc++6=14.2.0-4ubuntu2~24.04.1 binutils=2.42-4ubuntu2.11)
  if ! apt-get -y --no-install-recommends --no-remove install "${runtime[@]}" > /tmp/runtime.log 2>&1; then
    tail -n 45 /tmp/runtime.log >&2
    return 1
  fi
  for package in "${runtime[@]}"; do
    version=$(dpkg-query -W -f='${Version}' "${package%%=*}")
    test "$version" = "${package#*=}"
  done
  dpkg --audit > /tmp/runtime-audit
  test ! -s /tmp/runtime-audit
  dpkg-query -W -f='${Package}\t${Version}\t${Architecture}\t${Status}\n' | sort > "$input/clean-installed.tsv"
  install -d -o 65534 -g 65534 -m 0700 /work
  /usr/bin/setpriv --reuid=65534 --regid=65534 --clear-groups --no-new-privs \
    --inh-caps=-all --ambient-caps=-all \
    /usr/bin/env -i HOME=/work PATH=/usr/bin:/bin LC_ALL=C /bin/bash "$guard" --clean-engine
}

provision() {
  test "$(id -u)" -eq 0
  local mode=$4
  [[ "$mode" == smoke || "$mode" == engine || "$mode" == clean-target ]]
  verify_isolation "$1" "$2" "$3"
  (cd "$input"; sha256sum --check --quiet archives.sha256)
  sha256sum --check --quiet "$input/base.status.sha256"
  test -z "$(find /var/lib/dpkg/updates -mindepth 1 -maxdepth 1 -print -quit)"
  [[ -f /etc/resolv.conf && ! -L /etc/resolv.conf ]]
  : > /etc/resolv.conf
  install -d -m 0755 /usr/sbin
  printf '#!/bin/sh\nexit 101\n' > /usr/sbin/policy-rc.d
  chmod 0755 /usr/sbin/policy-rc.d
  cat > "$input/snapshot.sources" <<'APT'
Types: deb
URIs: file:/opt/noble-input/mirror
Suites: noble noble-updates noble-security
Components: main universe
Architectures: amd64
Targets: Packages
PDiffs: no
Signed-By: /opt/noble-input/ubuntu.gpg F6ECB3762474EDA9D21B7022871920D1991BC93C
APT
  touch "$input/empty.conf"
  mkdir -m 0755 "$input/empty"
  cat > "$input/provisioning.conf" <<'APT'
Dir::Etc::main "/opt/noble-input/empty.conf";
Dir::Etc::parts "/opt/noble-input/empty";
Dir::Etc::preferences "/opt/noble-input/empty.conf";
Dir::Etc::preferencesparts "/opt/noble-input/empty";
Dir::Etc::sourceparts "/opt/noble-input/empty";
Dir::Etc::sourcelist "/opt/noble-input/snapshot.sources";
APT::Architecture "amd64";
APT::Architectures { "amd64"; };
APT::Install-Suggests "false";
APT::Install-Recommends "false";
APT::Get::Always-Include-Phased-Updates "true";
Acquire::Languages "none";
Acquire::AllowInsecureRepositories "false";
Acquire::AllowDowngradeToInsecureRepositories "false";
Acquire::Check-Valid-Until "true";
Acquire::CompressionTypes::Order { "xz"; };
APT
  export APT_CONFIG="$input/provisioning.conf" DEBIAN_FRONTEND=noninteractive
  apt-get update --error-on=any
  if [[ "$mode" == clean-target ]]; then
    provision_runtime
    return
  fi
  local roots
  mapfile -t roots < "$input/roots.txt"
  test "${#roots[@]}" -eq 23
  apt-get --simulate --no-install-recommends --no-remove install "${roots[@]}" > /tmp/apt.plan
  awk '
    /^Inst / {
      version = ($3 ~ /^\[/ ? $4 : $3)
      if (version !~ /^\(/ || !match($0,/ \[(amd64|all)\]\)/)) exit 1
      name = $2
      sub(/:(amd64|all)$/, "", name)
      print name "\t" substr(version,2) "\t" substr($0,RSTART+2,RLENGTH-4)
      count++
    }
    /^(Remv|Purg) / {exit 1}
    END {if (count!=104) exit 1}
  ' /tmp/apt.plan | sort > /tmp/transaction.tsv
  cmp "$input/transaction.tsv" /tmp/transaction.tsv
  printf '%s\n' 'Offline APT simulation matched all 104 exact changes.'
  if ! apt-get -y --no-install-recommends --no-remove install "${roots[@]}" > /tmp/provision.log 2>&1; then
    tail -n 45 /tmp/provision.log >&2
    return 1
  fi
  dpkg-query -W -f='${Package}\t${Version}\t${Architecture}\t${Status}\n' | sort > /tmp/installed.tsv
  cmp "$input/installed.tsv" /tmp/installed.tsv
  dpkg --audit > /tmp/dpkg-audit
  test ! -s /tmp/dpkg-audit
  printf 'Verified %s installed package tuples and empty dpkg audit\n' "$(wc -l < /tmp/installed.tsv)"
  sha256sum /tmp/installed.tsv

  for tool in /usr/bin/awk /usr/bin/gcc /usr/bin/g++ /usr/bin/ld /usr/bin/as /usr/bin/ar \
              /usr/bin/python3 /usr/bin/pkg-config /usr/bin/cmake /usr/bin/meson /usr/bin/ninja /usr/bin/nasm; do
    printf '%s -> %s\n' "$tool" "$(readlink -e "$tool")"
    sha256sum "$tool"
  done
  for name in cc1 cc1plus collect2; do
    helper=$(/usr/bin/g++ -print-prog-name="$name")
    test "$helper" != "$name"
    sha256sum "$helper"
    dpkg-query --search "$(readlink -e "$helper")"
  done
  for name in Scrt1.o libgcc.a libstdc++.so; do
    library=$(/usr/bin/g++ -print-file-name="$name")
    test "$library" != "$name"
    sha256sum "$library"
  done
  install -d -o 65534 -g 65534 -m 0700 /work
  /usr/bin/setpriv --reuid=65534 --regid=65534 --clear-groups --no-new-privs \
    --inh-caps=-all --ambient-caps=-all \
    /usr/bin/env -i HOME=/work PATH=/usr/bin:/bin LC_ALL=C /bin/bash "$guard" --compiler
  printf '%s\n' 'Clean Noble C and C++ compiler smoke passed.'
  if [[ "$mode" == engine ]]; then
    /usr/bin/setpriv --reuid=65534 --regid=65534 --clear-groups --no-new-privs \
      --inh-caps=-all --ambient-caps=-all \
      /usr/bin/env -i HOME=/work PATH=/usr/bin:/bin LC_ALL=C /bin/bash "$engine_builder"
  fi
}

make_root() {
  local stage=$1 image=$2 target=$3 outside_net=$4 outside_pid=$5 socket_path=$6 self=$7 mode=$8
  local owner
  owner=$(dirname "$stage")
  [[ "$$" == 1 && "$(id -u)" == 0 ]]
  test "$(readlink /proc/self/ns/net)" != "$outside_net"
  test "$(findmnt -n -o PROPAGATION --target /)" = private
  [[ "$(basename "$owner")" =~ ^ffmpeg-noble-build\.[A-Za-z0-9]{8}$ ]]
  test "$(realpath -e "$owner")" = "$owner"
  [[ "$stage" == "$owner/staged" && "$image" == "$owner/root.ext4" ]]
  [[ "$target" == "$owner/rootfs" && "$socket_path" == "$owner/outside.sock" ]]
  [[ ! -L "$stage" && ! -L "$image" && ! -L "$target" ]]
  mount -o loop,nosuid,nodev "$image" "$target"
  findmnt -n -o FSTYPE --target "$target" | grep -Fx ext4
  chown 0:0 "$target"
  chmod 0755 "$target"
  (
    cd "$stage"
    printf '%s  %s\n' "$base_sha" "$base_image" | sha256sum --check --quiet
  )
  tar --numeric-owner --same-owner --same-permissions -xzf "$stage/$base_image" -C "$target"
  for directory in dev proc run sys opt; do
    [[ -d "$target/$directory" && ! -L "$target/$directory" ]]
  done
  install -d -m 0755 "$target$input"
  install -m 0644 "$self" "$target$guard"
  cp -r --preserve=links "$stage/mirror" "$target$input/"
  find "$target$input/mirror" -type d -exec chmod 0755 {} +
  find "$target$input/mirror" -type f -exec chmod 0644 {} +
  for file in ubuntu.gpg archives.sha256 transaction.tsv installed.tsv roots.txt base.status.sha256; do
    install -m 0644 "$stage/$file" "$target$input/"
  done
  if [[ "$mode" == engine ]]; then
    install -m 0644 "$stage/build-engine.sh" "$target$engine_builder"
    cp -r "$stage/engine" "$target$input/"
    find "$target$input/engine" -type d -exec chmod 0755 {} +
    find "$target$input/engine" -type f -exec chmod 0644 {} +
  elif [[ "$mode" == clean-target ]]; then
    install -d -m 0755 "$target$input/runtime-pair/ffbuild"
    for file in ffmpeg ffprobe; do
      install -m 0555 "$stage/runtime-pair/$file" "$target$input/runtime-pair/$file"
    done
    for file in config.h config_components.h ffbuild/config.mak pair.sha256; do
      install -m 0444 "$stage/runtime-pair/$file" "$target$input/runtime-pair/$file"
    done
  fi
  mount -t proc -o ro,nosuid,nodev,noexec proc "$target/proc"
  mount -t tmpfs -o nosuid,noexec,size=65536,mode=755 tmpfs "$target/dev"
  mknod -m 0666 "$target/dev/null" c 1 3
  mknod -m 0666 "$target/dev/zero" c 1 5
  mknod -m 0666 "$target/dev/random" c 1 8
  mknod -m 0666 "$target/dev/urandom" c 1 9
  ln -s /proc/self/fd "$target/dev/fd"
  ln -s fd/0 "$target/dev/stdin"
  ln -s fd/1 "$target/dev/stdout"
  ln -s fd/2 "$target/dev/stderr"
  mount -t tmpfs -o nosuid,nodev,noexec,size=16777216,mode=755 tmpfs "$target/run"
  mkdir -m 1777 "$target/run/lock"
  mkdir "$target/.previous-root"
  cd "$target"
  pivot_root . .previous-root
  cd /
  umount -l /.previous-root
  rmdir /.previous-root
  exec /usr/bin/setpriv --clear-groups --no-new-privs \
    --bounding-set=-all,+chown,+dac_override,+fowner,+fsetid,+kill,+setgid,+setuid \
    --inh-caps=-all --ambient-caps=-all \
    /usr/bin/env -i HOME=/root PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C \
    /bin/bash "$guard" --provision "$outside_net" "$outside_pid" "$socket_path" "$mode" </dev/null
}

case "$*" in
  --compiler) verify_compiler; exit ;;
  --clean-engine) verify_clean_engine; exit ;;
esac
if [[ "$#" == 5 && "$1" == --provision ]]; then shift; provision "$@"; exit; fi
if [[ "$#" == 9 && "$1" == --make-root ]]; then shift; make_root "$@"; exit; fi
mode=smoke
minimum_gib=5
image_size=3G
limit=420
clean_target=false
if [[ "$#" == 1 && ( "$1" == --engine || "$1" == --engine-clean-target ) ]]; then
  if [[ "$1" == --engine-clean-target ]]; then clean_target=true; fi
  mode=engine
  minimum_gib=6
  image_size=4G
  limit=1500
  shift
fi
test "$#" -eq 0
test "$(uname -sm)" = 'Linux x86_64'
test "$(id -u)" -ne 0
parent=$(realpath -e "$RUNNER_TEMP")
test -d "$parent"
test "$(df -B1 --output=avail "$parent" | tail -n 1)" -ge $((minimum_gib * 1024 ** 3))
sudo -n unshare --mount --propagation private --net --pid --fork --kill-child --ipc --uts /bin/true
self=$(realpath -e "$0")
script_dir=$(dirname "$self")
run_root=$(mktemp -d -- "$parent/ffmpeg-noble-build.XXXXXXXX")
staged="$run_root/staged"
rootfs="$run_root/rootfs"
image="$run_root/root.ext4"
outside_socket="$run_root/outside.sock"
mkdir "$staged" "$rootfs"
umask 077

timeout --signal=TERM --kill-after=10 300 \
  /usr/bin/python3 -EsB "$script_dir/ubuntu-lock/stage-noble-toolchain.py" "$staged"
if [[ "$mode" == engine ]]; then
  timeout --signal=TERM --kill-after=10 180 \
    /usr/bin/python3 -EsB "$script_dir/ubuntu-lock/stage-noble-engine.py" "$staged/engine"
  install -m 0644 "$script_dir/build-noble-engine.sh" "$staged/build-engine.sh"
  sha256sum "$staged/build-engine.sh"
fi
/usr/bin/python3 -IB - "$outside_socket" <<'PY'
import socket, sys
with socket.socket(socket.AF_UNIX) as sentinel:
    sentinel.bind(sys.argv[1])
PY
test -S "$outside_socket"
fallocate -l "$image_size" "$image"
mkfs.ext4 -q -F -m 0 "$image"
outside_net=$(readlink /proc/self/ns/net)
outside_pid=$(readlink /proc/self/ns/pid)

run_private_root() {
  local phase=$1 budget=$2 result=0 loops visible_mount
  sudo -n env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C \
    timeout --signal=TERM --kill-after=10 "$budget" \
    unshare --mount --propagation private --net --pid --fork --kill-child=SIGKILL --ipc --uts \
    /bin/bash "$self" --make-root "$staged" "$image" "$rootfs" "$outside_net" "$outside_pid" "$outside_socket" "$self" "$phase" || result=$?
  test -S "$outside_socket" || return 1
  for _ in 1 2 3 4 5; do
    loops=$(sudo -n losetup -j "$image") || return 1
    if [[ -z "$loops" ]]; then break; fi
    sleep 1
  done
  test -z "$loops" || return 1
  visible_mount=$(findmnt -n -o TARGET --target "$rootfs") || return 1
  test "$visible_mount" != "$rootfs" || return 1
  printf '%s\n' 'Root and process namespace closed and loop device released.'
  return "$result"
}

recover_build_pair() {
  local pair="$staged/runtime-pair" file
  mkdir -m 0700 "$pair" "$run_root/target-capture"
  mkdir -m 0700 "$pair/ffbuild"
  (
    cd "$pair"
    node -e 'for (const [name, digest] of Object.entries(require(process.argv[1]).FILES)) console.log(digest + "  " + name)' \
      "$script_dir/check-noble-engine-loader.cjs" > pair.sha256
    for file in ffmpeg ffprobe config.h config_components.h ffbuild/config.mak; do
      debugfs -R "dump /work/engine/source/ffmpeg/$file $file" "$image" >/dev/null
      test -f "$file"
      test ! -L "$file"
    done
    sha256sum --strict --check --quiet pair.sha256
  )
}

verify_target_capture() {
  local capture="$run_root/target-capture" role kind stream
  (
    cd "$capture"
    debugfs -R 'dump /opt/noble-input/clean-installed.tsv installed.tsv' "$image" >/dev/null
    debugfs -R 'dump /work/clean-runtime/libraries.tsv libraries.tsv' "$image" >/dev/null
    debugfs -R 'dump /work/clean-runtime/smoke.txt smoke.txt' "$image" >/dev/null
    test "$(cat smoke.txt)" = $'codec_name=h264\npix_fmt=yuv420p\nnb_read_frames=12'
    for role in ffmpeg ffprobe; do
      for kind in h l d V loader; do
        for stream in stdout stderr status; do
          debugfs -R "dump /work/clean-runtime/$role.$kind.$stream $role.$kind.$stream" "$image" >/dev/null
        done
      done
    done
    /usr/bin/python3 -IB - "$staged/runtime-pair/pair.sha256" <<'PY'
import hashlib, json, pathlib, sys

def bounded(name):
    path = pathlib.Path(name)
    assert path.is_file() and not path.is_symlink()
    assert path.stat().st_size <= 262144
    return path.read_bytes()

files = {}
for line in pathlib.Path(sys.argv[1]).read_text(encoding="ascii").splitlines():
    digest, name = line.split("  ", 1)
    assert name not in files
    files[name] = digest

tools = {}
for role in ("ffmpeg", "ffprobe"):
    tool = dict(binarySha256=files[role])
    for flag, name in (("h", "elfHeader"), ("l", "programHeaders"), ("d", "dynamic"), ("V", "versionNeeds"), ("loader", "loader")):
        stdout = bounded(f"{role}.{flag}.stdout").decode("ascii")
        stderr = bounded(f"{role}.{flag}.stderr").decode("ascii")
        status = bounded(f"{role}.{flag}.status")
        assert status == b"0\n"
        tool[name] = dict(exitCode=int(status), stdout=stdout, stderr=stderr)
    tools[role] = tool

libraries = {}
for line in bounded("libraries.tsv").decode("ascii").splitlines():
    name, soname, path, size, digest = line.split("\t")
    assert name not in libraries
    libraries[name] = dict(sonamePath=soname, path=path, size=int(size), sha256=digest)
installed = bounded("installed.tsv")
assert installed and installed.endswith(b"\n")
receipt = dict(version=1, target=dict(distribution="ubuntu", versionId="24.04", architecture="x86_64",
    provisioningSha256=hashlib.sha256(installed).hexdigest()), files=files, tools=tools, libraries=libraries)
with open("receipt.json", "x", encoding="ascii") as destination:
    json.dump(receipt, destination)
PY
    node "$script_dir/check-noble-engine-loader.cjs" receipt.json > checked.json
    node -e 'const c = require("./checked.json"); console.log("NOBLE_CLEAN_TARGET_PACKAGES", c.target.provisioningSha256); for (const [role, tool] of Object.entries(c.tools)) console.log("NOBLE_CLEAN_ENGINE_LOADER", role, Object.keys(tool.resolved).sort().join(","))'
    printf 'NOBLE_CLEAN_ENGINE_RECEIPT %s\n' "$(sha256sum receipt.json | cut -d' ' -f1)"
    printf '%s\n' 'NOBLE_CLEAN_ENGINE_VERIFIED'
  )
}

run_private_root "$mode" "$limit"
if [[ "$clean_target" == true ]]; then
  recover_build_pair
  build_fs=$(blkid -p -s UUID -o value -- "$image")
  test -n "$build_fs"
  test -f "$image"
  test ! -L "$image"
  test "$(realpath -e "$image")" = "$run_root/root.ext4"
  rm -- "$image"
  test "$(df -B1 --output=avail "$parent" | tail -n 1)" -ge $((4 * 1024 ** 3))
  fallocate -l 3G "$image"
  mkfs.ext4 -q -F -m 0 "$image"
  target_fs=$(blkid -p -s UUID -o value -- "$image")
  test -n "$target_fs" && test "$target_fs" != "$build_fs"
  run_private_root clean-target 420
  verify_target_capture
fi
