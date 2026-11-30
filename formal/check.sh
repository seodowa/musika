#!/usr/bin/env bash
# Model-checks formal/play-queue/PlayQueue.tla with TLC.
# Usage: formal/check.sh [config ...]   (default: PlayQueue PlayQueueOneFrame PlayQueueRaces)
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
jar="$here/.tools/tla2tools-1.7.4.jar"
sha="936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88"

if [ ! -f "$jar" ]; then
  mkdir -p "$here/.tools"
  curl -sSfL -o "$jar.part" https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar
  echo "$sha  $jar.part" | sha256sum -c --quiet
  mv "$jar.part" "$jar"
fi

configs=("$@")
[ ${#configs[@]} -eq 0 ] && configs=(PlayQueue PlayQueueOneFrame PlayQueueRaces)

status=0
cd "$here/play-queue"
for config in "${configs[@]}"; do
  echo "== $config"
  out="$here/.tools/$config.out"
  java -XX:+UseParallelGC -cp "$jar" tlc2.TLC -workers auto -deadlock \
    -metadir "$here/.tools/states/$config" -config "$config.cfg" PlayQueue.tla > "$out" 2>&1 || true
  if grep -q "No error has been found" "$out"; then
    grep -E "distinct states found, 0 states left" "$out"
    echo "PASS $config"
  else
    grep -E "^Error|violated" "$out" | head -3
    echo "FAIL $config (full trace: $out)"
    status=1
  fi
done
exit $status
