#!/usr/bin/env bash
# Runs Yeti with a model on small devices made with Docker, and prints memory and speed.
#   pnpm build:bin && edgetest/run.sh <model.gguf> [memory:cores ...]
# With Docker Desktop but without its WSL integration: DOCKER=/path/to/docker.exe edgetest/run.sh ...
set -euo pipefail

model=${1:?"Usage: edgetest/run.sh <model.gguf> [memory:cores ...]"}
shift
[ $# -gt 0 ] || set -- 512m:1 1g:1 4g:4
docker=${DOCKER:-docker}
here=$(cd "$(dirname "$0")" && pwd)
name=yeti-edgetest

context=$(mktemp -d)
trap 'rm -rf "$context"; "$docker" rm -f "$name" >/dev/null 2>&1 || true' EXIT
cp "$here"/{Dockerfile,yeti.yaml,bench.mjs} "$here/../dist/yeti" "$context"
cp -L "$model" "$context/model.gguf"
echo "Building the image. The first time, this downloads about 150 MB."
tar -C "$context" -cf - . | "$docker" build -t "$name" -

memory() {
  "$docker" exec "$name" sh -c '
    cd /sys/fs/cgroup
    mb() { echo $(($1 / 1048576)); }
    echo "  memory             $(mb "$(cat memory.current)") MB now, $(mb "$(cat memory.peak)") MB at most, $(sed -n "s/^oom_kill //p" memory.events) stopped for lack of memory"'
}

for device in "$@"; do
  size=${device%:*} cores=${device#*:}
  echo "$size memory, $cores cores"
  # Linux counts a file for the container that read it first, so the files must leave the memory before each run.
  "$docker" run --rm "$name" sh -c 'find /edge -type f -exec dd if={} iflag=nocache count=0 status=none ";"'
  # Fixed cores and not --cpus, or llama.cpp starts a thread for every core of this machine.
  "$docker" run -d --init --name "$name" --memory "$size" --memory-swap "$size" --cpuset-cpus "0-$((cores - 1))" "$name" >/dev/null
  for _ in $(seq 100); do
    "$docker" logs "$name" 2>&1 | grep -q "is running" && break
    sleep 0.1
  done
  memory
  "$docker" run --rm --network "container:$name" "$name" bun bench.mjs || echo "  the client failed"
  memory
  "$docker" logs "$name" 2>&1 | grep -E '>|^yeti:' | sed 's/^/  log: /' || true
  "$docker" rm -f "$name" >/dev/null
done
