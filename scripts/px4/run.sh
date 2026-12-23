#!/usr/bin/env bash
# Offline only. No interface to a real vehicle, address or arbitrary waypoint.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
python="$HOME/neurofly-sitl-116/venv/bin/python"
binary="$HOME/neurofly-sitl-116/PX4-Autopilot/build/px4_sitl_default/bin/px4"
[[ -x "$python" && -x "$binary" ]] || { echo 'Run bash scripts/px4/build.sh first.' >&2; exit 1; }
case "${1:-all}" in
  all) aircraft=(quad hex flapping plane) ;;
  quad|hex|flapping|plane) aircraft=("$1") ;;
  *) echo "Usage: bash scripts/px4/run.sh [all|quad|hex|flapping|plane] [loss fraction] [speed]" >&2; exit 2 ;;
esac
mkdir -p results
run=$(mktemp -d "results/px4-run-$(date +%Y%m%d-%H%M%S)-XXXX")
echo "Local flight logs in $run"
failed=0
for model in "${aircraft[@]}"; do
  unshare --net --mount --propagation private bash -ec '
    mount -t tmpfs -o size=128M tmpfs /tmp
    ip link set lo up
    exec "$@"
  ' nf "$python" -B scripts/px4/mission.py "$model" --in-flight --loss "${2:-.15}" --speed "${3:-5}" --output "$run/$model" || failed=1
done
if [[ -f scripts/px4/report.py ]]; then
  "$python" -B scripts/px4/report.py "$run" --output "$run/index.html"
  "$python" -B scripts/px4/report.py "$run" results/px4*/*/report.json --output results/px4/index.html
fi
exit "$failed"
