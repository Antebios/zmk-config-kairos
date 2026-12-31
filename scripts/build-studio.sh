#!/bin/sh
set -eu
root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
workspace=$(realpath "${1:?Pass the initialized ZMK workspace}")
image=zmkfirmware/zmk-build-arm@sha256:edb1c953438c6f720ddb79c3762f3972013b7fbbaf4fff3592fc869983e7afc5
docker run --rm -v "$root:/config:ro" "$image" sh -ec \
    'gcc -std=c11 -Wall -Wextra -Werror /config/tests/kairos-telemetry/rgb_test.c -o /tmp/rgb-test; /tmp/rgb-test'
for side in left right; do
    shield="kairos44_right kairos44_trackpad"
    if [ "$side" = left ]; then
        shield="kairos44_left nice_view kairos44_trackpad_receiver"
    fi
    dir="build-kairos44-$side-studio"
    docker run --rm -e ZEPHYR_BASE=/work/zmk/zephyr \
        -v "$workspace:/work/zmk" -v "$root:/config:ro" -w /work/zmk "$image" \
        west build -s app -d "$dir" -b nice_nano_v2 -- \
        -DZephyr_DIR=/work/zmk/zephyr/share/zephyr-package/cmake \
        -DZMK_CONFIG=/config/config '-DZMK_EXTRA_MODULES=/config;/work/zmk/cirque-input-module' \
        "-DSHIELD=$shield kairos44_studio"
    grep -qx 'CONFIG_KAIROS44_RGB_STUDIO=y' "$workspace/$dir/zephyr/.config"
    test -s "$workspace/$dir/zephyr/zmk.uf2"
    docker run --rm -e ZEPHYR_BASE=/work/zmk/zephyr -v "$workspace:/work/zmk:ro" \
        -v "$root:/config:ro" "$image" python3 /config/scripts/validate_firmware.py \
        "/work/zmk/$dir" --keys 44 --side "$side" --trackpad \
        --baseline "/work/zmk/build-kairos44-$side"
done
