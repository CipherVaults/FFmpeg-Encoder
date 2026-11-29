#!/usr/bin/env bash
# Run only as the unprivileged builder inside the verified offline Noble root.
set -euo pipefail
umask 022
test "$(id -u)" -eq 65534
test "$(awk '/^Cap(Eff|Prm|Inh|Amb):/ && $2=="0000000000000000" {n++} END {print n+0}' /proc/self/status)" -eq 4
test "$(awk '{print $5}' /proc/self/mountinfo | sort)" = $'/\n/dev\n/proc\n/run'
test -z "$(awk 'NR>1 && $2=="00000000" {print $1}' /proc/net/route)"
test -z "$(awk -F: 'NR>2 {gsub(/ /,"",$1);if ($1!="lo") print $1}' /proc/net/dev)"
test ! -e /.previous-root

input=/opt/noble-input/engine
work=/work/engine
prefix="$work/prefix"
mkdir "$work"
cd "$work"
mkdir source build logs notices tmp
export TMPDIR="$work/tmp"
export LC_ALL=C TZ=UTC SOURCE_DATE_EPOCH=1795917600
export CC=/usr/bin/gcc CXX=/usr/bin/g++ AR=/usr/bin/ar NM=/usr/bin/nm RANLIB=/usr/bin/ranlib
export PKG_CONFIG=/usr/bin/pkg-config PKG_CONFIG_LIBDIR="$prefix/lib/pkgconfig"
(cd "$input"; sha256sum --strict --check sources.sha256)
test "$(date --utc --date="@$SOURCE_DATE_EPOCH" +%FT%TZ)" = '2026-11-29T02:00:00Z'

run() {
  local label=$1
  shift
  printf '%s $ ' "$label"
  printf '%q ' "$@"
  printf '\n'
  if ! "$@" > "$work/logs/$label.log" 2>&1; then
    tail -n 100 "$work/logs/$label.log" >&2
    return 1
  fi
  tail -n 3 "$work/logs/$label.log"
}

unpack() {
  local package=$1 archive=$2 patchname
  mkdir "source/$package"
  tar --extract --file="$input/$archive" --directory="source/$package" \
    --strip-components=1 --no-same-owner --no-same-permissions
  if [[ -f "$input/$package/series" ]]; then
    while IFS= read -r patchname; do
      patch --batch --forward --fuzz=0 --strip=1 --directory="source/$package" \
        --input="$input/$package/$patchname"
    done < "$input/$package/series"
  fi
  if [[ -f "$input/$package/debian-copyright" ]]; then
    cp "$input/$package/debian-copyright" "notices/$package.debian-copyright"
  fi
}

unpack ffmpeg ffmpeg-9.0.2.tar.xz
unpack numactl numactl-2.0.19.tar.gz
unpack x264 x264_0.164.3108+git31e19f9.orig.tar.gz
unpack x265 x265_4.1.orig.tar.xz
unpack dav1d dav1d_1.5.1.orig.tar.xz
unpack svt-av1 svt-av1_2.3.0+dfsg.orig.tar.xz
patch --batch --forward --fuzz=0 --strip=1 --directory=source/x265 \
  --input="$input/x265/archive-version.patch"

# The codec build takes place at the same absolute paths on both runners.
(
  cd source/numactl
  run numa-config ./configure --prefix="$prefix" --libdir="$prefix/lib" --enable-static --disable-shared
  run numa-build make -j4
  run numa-install make install
)
(
  cd source/x264
  run x264-config ./configure --prefix="$prefix" --libdir="$prefix/lib" --enable-static \
    --disable-cli --enable-pic --bit-depth=all --chroma-format=all --disable-gpac --disable-opencl
  run x264-build make -j4
  run x264-install make install
)
x265_flags=(-G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$prefix" -DLIB_INSTALL_DIR=lib
  -DENABLE_SHARED=OFF -DENABLE_CLI=OFF -DENABLE_ASSEMBLY=ON -DENABLE_PIC=ON -DENABLE_LIBNUMA=ON
  -DNUMA_ROOT_DIR:PATH="$prefix" -DNUMA_INCLUDE_DIR:PATH="$prefix/include" -DNUMA_LIBRARY:FILEPATH="$prefix/lib/libnuma.a")
run x265-12-config cmake -S source/x265/source -B build/x265-12 "${x265_flags[@]}" \
  -DHIGH_BIT_DEPTH=ON -DMAIN12=ON -DEXPORT_C_API=OFF
run x265-10-config cmake -S source/x265/source -B build/x265-10 "${x265_flags[@]}" \
  -DHIGH_BIT_DEPTH=ON -DEXPORT_C_API=OFF
run x265-12-build cmake --build build/x265-12 --parallel 4 --target x265-static
run x265-10-build cmake --build build/x265-10 --parallel 4 --target x265-static
run x265-8-config cmake -S source/x265/source -B build/x265-8 "${x265_flags[@]}" \
  -DLINKED_10BIT=ON -DLINKED_12BIT=ON -DEXTRA_LINK_FLAGS=-L. \
  '-DEXTRA_LIB=x265_main10.a;x265_main12.a'
cp build/x265-10/libx265.a build/x265-8/x265_main10.a
cp build/x265-12/libx265.a build/x265-8/x265_main12.a
run x265-8-build cmake --build build/x265-8 --parallel 4 --target x265-static
for depth in 8 10 12; do
  grep -Fx "NUMA_LIBRARY:FILEPATH=$prefix/lib/libnuma.a" "build/x265-$depth/CMakeCache.txt"
  grep -Fx 'NUMA_V2:INTERNAL=1' "build/x265-$depth/CMakeCache.txt"
done
run x265-install cmake --install build/x265-8
(
  cd build/x265-8
  /usr/bin/ar -M <<'MRI'
CREATE libx265-multilib.a
ADDLIB libx265.a
ADDLIB x265_main10.a
ADDLIB x265_main12.a
SAVE
END
MRI
  install -m 0644 libx265-multilib.a "$prefix/lib/libx265.a"
)

run dav1d-config meson setup --prefix="$prefix" --libdir=lib --wrap-mode=nodownload \
  --default-library=static --buildtype=release -Dbitdepths=8,16 \
  -Denable_tools=false -Denable_tests=false -Denable_docs=false build/dav1d source/dav1d
run dav1d-build meson compile --jobs 4 -C build/dav1d
run dav1d-install meson install --no-rebuild -C build/dav1d
run svt-config cmake -S source/svt-av1 -B build/svt-av1 -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_INSTALL_PREFIX="$prefix" -DCMAKE_INSTALL_LIBDIR=lib \
  -DCMAKE_OUTPUT_DIRECTORY="$work/build/svt-av1/out" -DBUILD_SHARED_LIBS=OFF \
  -DBUILD_APPS=OFF -DBUILD_TESTING=OFF -DSVT_AV1_PGO=OFF -DSVT_AV1_LTO=OFF \
  -DREPRODUCIBLE_BUILDS=ON -DEXCLUDE_HASH=ON -DNATIVE=OFF -DUSE_EXTERNAL_CPUINFO=OFF
run svt-build cmake --build build/svt-av1 --parallel 4
run svt-install cmake --install build/svt-av1

# Keep the upstream static metadata and require each codec to resolve to our archive.
modules=(x264 x265 dav1d SvtAv1Enc)
archives=(x264 x265 dav1d SvtAv1Enc)
for i in "${!modules[@]}"; do
  module=${modules[i]}
  archive=${archives[i]}
  test -f "$prefix/lib/lib$archive.a"
  test "$(pkg-config --variable=pcfiledir "$module")" = "$PKG_CONFIG_LIBDIR"
  sed -i -E "s/(^|[[:space:]])-l$archive($|[[:space:]])/\1-l:lib$archive.a\2/g" \
    "$PKG_CONFIG_LIBDIR/$module.pc"
done
test -f "$prefix/lib/libnuma.a"
test -z "$(find "$prefix/lib" -name '*.so*' -print -quit)"
if ! pkg-config --static --libs x265 | grep -Eq '(^| )-lnuma( |$)'; then
  printf '%s\n' 'x265 static metadata has no NUMA dependency.' >&2
  exit 1
fi
sed -i -E 's/(^|[[:space:]])-lnuma($|[[:space:]])/\1-l:libnuma.a\2/g' "$PKG_CONFIG_LIBDIR/x265.pc"
for module in "${modules[@]}"; do
  pkg-config --modversion "$module"
  libs=$(pkg-config --static --libs "$module")
  printf '%s\n' "$libs"
  grep -F -- "-l:lib$module.a" <<< "$libs"
done
cat > build/x265-depths.c <<'C'
#include <x265.h>
int main(void) {
    const int depths[] = {8, 10, 12};
    for (unsigned i = 0; i < sizeof(depths) / sizeof(depths[0]); ++i) {
        const x265_api *api = x265_api_get(depths[i]);
        if (!api || api->bit_depth != depths[i])
            return 1;
    }
    return 0;
}
C
read -r -a x265_pkg <<< "$(pkg-config --static --cflags --libs x265)"
run x265-link /usr/bin/gcc -std=c17 -Wall -Wextra -Werror build/x265-depths.c \
  -o build/x265-depths "${x265_pkg[@]}"
run x265-depths ./build/x265-depths

# libm is a linker script in the pinned Noble libc development package.
# Its vector math library comes from the matching signed libc6 archive.
libmvec=/usr/lib/x86_64-linux-gnu/libmvec.so.1
test "$(dpkg-query -W -f='${Version}' libc6:amd64)" = '2.39-0ubuntu8.12'
printf '%s  %s\n' '0d658201b7db51447c7b860f3d9eddb04017439955f7b13d28541d609012c32d' "$libmvec" \
  | sha256sum --strict --check
readelf -dW "$libmvec" | grep -F 'Library soname: [libmvec.so.1]'

allow_system_library() {
  case "$1" in
    libc.so.6|libm.so.6|libmvec.so.1|libgcc_s.so.1|libstdc++.so.6|libatomic.so.1) ;;
    *) printf 'Unexpected dynamic dependency %s\n' "$1" >&2; return 1 ;;
  esac
}

(
  cd source/ffmpeg
  if ! run ffmpeg-config ./configure --prefix=/usr --cc="$CC" --cxx="$CXX" \
    --ar="$AR" --nm="$NM" --ranlib="$RANLIB" --pkg-config="$PKG_CONFIG" --pkg-config-flags=--static \
    --disable-network --disable-autodetect --disable-shared --enable-static --disable-ffplay \
    --disable-doc --disable-debug --disable-x86asm --enable-pthreads --enable-gpl \
    --enable-libx264 --enable-libx265 --enable-libdav1d --enable-libsvtav1; then
    tail -n 80 ffbuild/config.log >&2
    exit 1
  fi
  run ffmpeg-build make -j4 ffmpeg ffprobe
  for bin in ffmpeg ffprobe; do
    readelf -h "$bin" | grep -F 'Advanced Micro Devices X86-64'
    readelf -lW "$bin" > "$work/logs/$bin.program-headers"
    grep -F '[Requesting program interpreter: /lib64/ld-linux-x86-64.so.2]' "$work/logs/$bin.program-headers"
    awk '$1=="GNU_STACK" && $7=="RW" {n++} END {exit n!=1}' "$work/logs/$bin.program-headers"
    readelf -dW "$bin" > "$work/logs/$bin.dynamic"
    if grep -Eq '\((RPATH|RUNPATH)\)' "$work/logs/$bin.dynamic"; then exit 1; fi
    readarray -t needed < <(sed -nE 's/.*\(NEEDED\).*\[([^]]+)\].*/\1/p' "$work/logs/$bin.dynamic")
    test "${#needed[@]}" -ge 2
    for library in "${needed[@]}"; do
      allow_system_library "$library"
    done
    ldd_report="$work/logs/$bin.loader"
    /usr/bin/env -i LC_ALL=C PATH=/bin:/usr/bin /lib64/ld-linux-x86-64.so.2 --list "./$bin" > "$ldd_report"
    cat "$ldd_report"
    while read -r library arrow location _; do
      case "$library" in
        linux-vdso.so.1|/lib64/ld-linux-x86-64.so.2) continue ;;
      esac
      allow_system_library "$library"
      test "$arrow" = '=>'
      case "$location" in
        /lib/x86_64-linux-gnu/"$library"|/usr/lib/x86_64-linux-gnu/"$library") ;;
        *) printf 'Unexpected loader path %s\n' "$location" >&2; exit 1 ;;
      esac
    done < "$ldd_report"
    readelf -VW "$bin" > "$work/logs/$bin.versions"
    grep -oE '(GLIBCXX|GLIBC|CXXABI)_[0-9.]+' "$work/logs/$bin.versions" | sort -Vu | tail -n 12
    "./$bin" -version > "$work/logs/$bin.version"
    grep -E "^$bin version 9\.0\.2([ -]|$)" "$work/logs/$bin.version"
    if strings "$bin" | grep -E '/home/runner/|/home/runner/work/|/opt/hostedtoolcache/' \
        > "$work/logs/$bin.host-paths"; then
      cat "$work/logs/$bin.host-paths" >&2
      exit 1
    fi
  done

  for specification in 'libx264 h264 yuv420p' 'libx264 h264 yuv420p10le' \
                       'libx265 hevc yuv420p' 'libx265 hevc yuv420p10le' \
                       'libsvtav1 av1 yuv420p' 'libsvtav1 av1 yuv420p10le'; do
    read -r encoder codec pixel <<< "$specification"
    output="$work/build/$codec-$pixel.mkv"
    extra=()
    case "$codec" in
      h264) extra=(-preset ultrafast) ;;
      hevc) extra=(-preset ultrafast -x265-params pools=none:frame-threads=1:log-level=error) ;;
      av1) extra=(-preset 12 -svtav1-params lp=1) ;;
    esac
    run "encode-$codec-$pixel" ./ffmpeg -nostdin -v error -f lavfi -i 'testsrc2=size=320x180:rate=24' \
      -frames:v 2 -an -c:v "$encoder" -threads 1 -pix_fmt "$pixel" "${extra[@]}" "$output"
    observed=$(./ffprobe -v error -count_frames -select_streams v:0 \
      -show_entries stream=codec_name,pix_fmt,nb_read_frames -of default=noprint_wrappers=1 "$output")
    expected=$(printf 'codec_name=%s\npix_fmt=%s\nnb_read_frames=2' "$codec" "$pixel")
    test "$observed" = "$expected"
    decoder=()
    if [[ "$codec" == av1 ]]; then decoder=(-c:v libdav1d); fi
    run "decode-$codec-$pixel" ./ffmpeg -nostdin -v error -xerror "${decoder[@]}" \
      -i "$output" -map 0:v:0 -f null -
    printf 'ENGINE_SMOKE %s %s %s 2\n' "$encoder" "$codec" "$pixel"
  done
  for bin in ffmpeg ffprobe; do
    read -r digest _ < <(sha256sum "$bin")
    printf 'ENGINE_SHA256 %s %s\n' "$bin" "$digest"
  done
  for config in config.h config_components.h ffbuild/config.mak; do
    read -r digest _ < <(sha256sum "$config")
    printf 'ENGINE_CONFIG_SHA256 %s %s\n' "$config" "$digest"
  done
)
