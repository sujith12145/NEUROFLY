#!/usr/bin/env bash
# Run with bash on Debian/Ubuntu. Requires git, make, gcc-13, g++-13,
# pkg-config, zip, unzip, bc and uv. Downloads stay outside the project.
set -euo pipefail

HERE=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
BASE="$HOME/neurofly-sitl-116"
REV=6ea3539157ca358c70a515878b77077af7d4611d
export UV_PYTHON_INSTALL_DIR="$BASE/python"
export CC=gcc-13 CXX=g++-13

UV="$BASE/uv"
if [[ ! -x "$UV" ]]; then
    UV=$(command -v uv) || { echo "Provide uv on PATH or at $BASE/uv" >&2; exit 1; }
fi

mkdir -p "$BASE"
cd "$BASE"
if [[ ! -d PX4-Autopilot/.git ]]; then
    git clone -q --depth 1 --branch v1.16.0 \
        https://github.com/PX4/PX4-Autopilot.git PX4-Autopilot
fi
if [[ "$(git -C PX4-Autopilot rev-parse HEAD)" != "$REV" ]]; then
    echo "Expected PX4 v1.16.0 ($REV). Existing checkout left unchanged." >&2
    exit 1
fi

# Git reuses populated modules at the recorded revisions.
git -C PX4-Autopilot submodule update --init --recursive --jobs 4 --depth 1 -- \
    src/modules/mavlink/mavlink \
    src/drivers/gps/devices \
    src/lib/heatshrink/heatshrink \
    src/lib/events/libevents \
    src/lib/crypto/monocypher \
    src/modules/uxrce_dds_client/Micro-XRCE-DDS-Client

if [[ ! -x venv/bin/python ]]; then
    "$UV" venv --python 3.11 venv
fi
venv/bin/python -c 'import sys; sys.exit(0 if sys.version_info[:2] == (3, 11) else "Expected Python 3.11 in venv")'
if ! cmp -s "$HERE/requirements.txt" <("$UV" pip freeze --python venv/bin/python); then
    "$UV" pip install --python venv/bin/python -r "$HERE/requirements.txt"
fi
source venv/bin/activate
python "$HERE/plant.py" "$BASE/PX4-Autopilot"

cd PX4-Autopilot
make px4_sitl_default
binary="$PWD/build/px4_sitl_default/bin/px4"
if [[ ! -x "$binary" ]] || ! LC_ALL=C grep -aFq 'NEUROFLY plant' "$binary"; then
    echo "SITL binary missing or SIH extension absent from $binary" >&2
    exit 1
fi
echo "Verified NEUROFLY SIH simulator at $binary"
