#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C

siso_revision=7bc9a0bfe050ef97e1712ff61c6f11952799e951
electron_revision=61f55c4ce540416b3e43f75f6c0f125d22e5e908
patched_tree=3d763942d25bc23d3b6e67542900be3ea091c790
siso_tree=0fd20d0fba9af076dac47a2bc888be8f4442e558
go_archive_sha=5c2c3b16caefa1d968a94c1daca04a7ca301a496d9b086e17ad77bb81393f053
lock_mod_sha=10814b00eff26544943e48fe08cb62e75e45dc401f177aaf8efa9a51437dfa98
lock_sum_sha=61401ee533f8c48aaff4ac4d305e9b8dd46c761caa3ea24557151986e19d6c68

verify_lock() {
  printf '%s  go.mod\n%s  go.sum\n' "$lock_mod_sha" "$lock_sum_sha" | sha256sum --check --status
}

clean_source() {
  local status
  status=$(git -C "$1/source" status --porcelain)
  test -z "$status"
}

offline() {
  local scratch=$1 outside_net=$2
  test "$(id -u)" -ne 0
  local inside_net interfaces default_routes
  inside_net=$(readlink /proc/self/ns/net)
  interfaces=$(awk -F: 'NR>2 {gsub(/ /,"",$1);print $1}' /proc/net/dev)
  default_routes=$(awk 'NR>1 && $2 == "00000000" {print $1}' /proc/net/route)
  test "$inside_net" != "$outside_net"
  test "$interfaces" = lo
  test -z "$default_routes"
  grep -q '^NoNewPrivs:[[:space:]]*1$' /proc/self/status
  python3 - <<'PY'
import errno
import socket
with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as route:
    route.settimeout(2)
    try:
        route.connect(("192.0.2.1", 443))
    except OSError as exc:
        assert exc.errno in (errno.ENETUNREACH, errno.EHOSTUNREACH), exc
    else:
        raise SystemExit("Network isolation check failed")
print("Offline network namespace and outbound refusal verified")
PY
  export GOENV=off GOWORK=off GOTOOLCHAIN=local GOSUMDB=off
  export GOPROXY="file://$scratch/proxy" GOFLAGS=-mod=readonly CGO_ENABLED=0 GOOS=linux GOARCH=amd64
  export GOMODCACHE="$scratch/module-cache"
  export HOME="$scratch/home" TMPDIR="$scratch/temp" PATH="$scratch/toolchain/go/bin:/usr/bin:/bin"
  mkdir -p "$HOME" "$TMPDIR" "$GOMODCACHE" "$scratch/out"
  cd "$scratch/source/siso"
  verify_lock
  test "$(go version)" = 'go version go1.26.5 linux/amd64'
  export GOCACHE="$scratch/test-cache"
  go test -count=1 ./execute/spawnhelper/ ./execute/localexec/
  for run in 1 2; do
    export GOCACHE="$scratch/build-cache-$run"
    go build -trimpath -buildvcs=false -o "$scratch/out/siso-$run" .
    readelf -h "$scratch/out/siso-$run" | grep 'Advanced Micro Devices X86-64'
    test "$(stat -c %s "$scratch/out/siso-$run")" -le 67108864
  done
  cmp "$scratch/out/siso-1" "$scratch/out/siso-2"
  verify_lock
  printf 'Equal Linux x64 Siso builds, %s bytes each\n' "$(stat -c %s "$scratch/out/siso-1")"
  sha256sum "$scratch/out/siso-1" "$scratch/out/siso-2" | awk '{print $1}'
  du -s -B1 --exclude=lost+found "$scratch"
}

if [[ "$#" == 3 && "$1" == --offline ]]; then
  offline "$2" "$3"
  exit
fi

test "$#" -eq 0
test "$(uname -s)" = Linux
test "$(uname -m)" = x86_64
test -n "$RUNNER_TEMP"
temp_root=$(realpath -e "$RUNNER_TEMP")
test -d "$temp_root"
case "$temp_root/" in
  /tmp/*|/run/*) printf '%s\n' 'Runner scratch would be hidden by the namespace masks.' >&2; exit 1 ;;
esac
available=$(df -B1 --output=avail "$temp_root" | tail -n 1)
test "$available" -ge $((8 * 1024 ** 3))
sudo -n unshare --net --mount --pid --fork --kill-child --mount-proc /bin/true
script_dir="$(dirname "$(realpath -e "$0")")"
run_root="$(mktemp -d "$temp_root/ffmpeg-siso.XXXXXX")"
scratch="$run_root/scratch"
mkdir "$scratch"
mounted=0
cleanup() {
  local result=$?
  trap - EXIT
  if [[ "$mounted" == 1 ]]; then sudo -n umount "$scratch" || result=1; fi
  exit "$result"
}
trap cleanup EXIT
fallocate -l 6G "$run_root/scratch.ext4"
mkfs.ext4 -q -F -m 0 "$run_root/scratch.ext4"
sudo -n mount -o loop,nosuid,nodev "$run_root/scratch.ext4" "$scratch"
mounted=1
sudo -n chown "$(id -u):$(id -g)" "$scratch"
printf 'Hosted supporting input proof on %s\n' "$(uname -srmo)"
df -B1 --output=size,avail "$scratch"

fetch() {
  local url=$1 target=$2 limit=$3
  curl --disable --proto '=https' --tlsv1.2 --fail --silent --show-error --max-time 150 \
    --max-filesize "$limit" --output "$target" "$url"
}
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_TERMINAL_PROMPT=0
git init --quiet --template='' "$scratch/source"
git -C "$scratch/source" fetch --quiet --depth=1 --no-tags --no-recurse-submodules \
  https://chromium.googlesource.com/build "$siso_revision"
test "$(git -C "$scratch/source" rev-parse FETCH_HEAD)" = "$siso_revision"
test "$(git -C "$scratch/source" rev-parse 'FETCH_HEAD^{tree}')" = 46079fd1bc6268e2ab97b9be5928117fe465c0e2
git -C "$scratch/source" checkout --quiet --detach FETCH_HEAD
git -C "$scratch/source" config user.name electron-ci
git -C "$scratch/source" config user.email ci@electronjs.org
patches=(
  '0002-siso-retry-transient-ERROR_INVALID_PARAMETER-when-op.patch'
  '0003-siso-do-not-let-background-subtree-upload-poison-the.patch'
  '0004-siso-retry-ENOBUFS-spawn-helper-writes-and-never-spl.patch'
)
patch_hashes=(
  771df7e5e98ab10735d7ec703688591b0d6bb9399c98935231a90373cbd9d3c3
  f749fb53478df7e50d8e71559108264bf1b03c9019de43f9ddc9d77aa7819c9a
  9257d0297b789d0425975c43b46cbdee06bec008455c7f7bf1b7f1b4bda37023
)
mkdir "$scratch/patches"
for n in "${!patches[@]}"; do
  file="$scratch/patches/${patches[$n]}"
  fetch "https://raw.githubusercontent.com/electron/electron/$electron_revision/.github/siso-patches/${patches[$n]}" "$file" 16384
  printf '%s  %s\n' "${patch_hashes[$n]}" "$file" | sha256sum --check --status
  git -C "$scratch/source" am --3way "$file"
done
test "$(git -C "$scratch/source" rev-parse 'HEAD^{tree}')" = "$patched_tree"
test "$(git -C "$scratch/source" rev-parse HEAD:siso)" = "$siso_tree"
clean_source "$scratch"
git -C "$scratch/source" fsck --strict --full --no-reflogs HEAD
printf 'Patched Siso source %s\n' "$siso_tree"
(cd "$scratch/source/siso" && verify_lock)

mkdir "$scratch/toolchain"
fetch https://dl.google.com/go/go1.26.5.linux-amd64.tar.gz "$scratch/go.tar.gz" 66879095
test "$(stat -c %s "$scratch/go.tar.gz")" -eq 66879095
printf '%s  %s\n' "$go_archive_sha" "$scratch/go.tar.gz" | sha256sum --check --status
tar --no-same-owner --no-same-permissions -xzf "$scratch/go.tar.gz" -C "$scratch/toolchain"
python3 -I "$script_dir/stage-locked-siso-proxy.py" "$scratch/source/siso/go.sum" "$scratch/proxy"
cp "$script_dir/verify-hosted-siso.sh" "$scratch/verify.sh"
outside_net="$(readlink /proc/self/ns/net)"
sudo -n unshare --net --mount --pid --fork --kill-child --mount-proc /bin/bash -s -- \
    "$scratch" "$(id -u)" "$(id -g)" "$outside_net" <<'NAMESPACE'
set -euo pipefail
scratch=$1
uid=$2
gid=$3
outside=$4
mount -t tmpfs -o ro,nosuid,nodev,noexec,size=65536 tmpfs /run
mount -t tmpfs -o ro,nosuid,nodev,noexec,size=65536 tmpfs /tmp
exec setpriv --reuid "$uid" --regid "$gid" --clear-groups --no-new-privs \
  --bounding-set=-all --inh-caps=-all --ambient-caps=-all \
  /usr/bin/env -i PATH=/usr/bin:/bin LC_ALL=C /bin/bash "$scratch/verify.sh" --offline "$scratch" "$outside"
NAMESPACE
clean_source "$scratch"
printf '%s\n' 'Offline process namespace closed; both tool builds stayed in ephemeral scratch.'
