#!/bin/sh
set -eu
# This tmpfs marker is scoped to this boot, PID 1 start and network namespace.
# No web server runs until the trusted controller has installed both policies.
token="$(cat /proc/sys/kernel/random/boot_id):$(awk '{print $22}' /proc/1/stat):$(readlink /proc/1/ns/net)"
attempt=0
until [ "$(cat /tmp/network-policy.ready 2>/dev/null || true)" = "$token" ]; do
    attempt=$((attempt + 1))
    if [ "$attempt" -ge 120 ]; then
        echo 'Network policy not ready; refusing to start Nginx.' >&2
        exit 1
    fi
    sleep 1
done
exec "$@"
