#!/bin/bash
# Installed by an administrator. The runner can only supply the release bytes.
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 077
exec 9>/run/lock/nodewar-deploy.lock
flock -n 9
bind=$(docker inspect -f '{{(index (index .HostConfig.PortBindings "8080/tcp") 0).HostIp}}' nodewar)
port=$(docker inspect -f '{{(index (index .HostConfig.PortBindings "8080/tcp") 0).HostPort}}' nodewar)
[[ -n "$bind" && "$port" =~ ^[0-9]+$ ]]
read -r -t 15 sha digest
[[ $sha =~ ^[0-9a-f]{40}$ && $digest =~ ^[0-9a-f]{64}$ ]]
work=$(mktemp -d /opt/nodewar/release.XXXXXXXX)
cleanup() {
  rm -f "$work/nodewar" "$work/Dockerfile"
  rmdir "$work"
}
trap cleanup EXIT
timeout 90 head -c 33554433 > "$work/nodewar"
[[ $(stat -c %s "$work/nodewar") -le 33554432 ]]
echo "$digest  $work/nodewar" | sha256sum -c -
chmod 0555 "$work/nodewar"
cat > "$work/Dockerfile" <<'EOF'
FROM scratch
COPY nodewar /nodewar
ENV PORT=8080
EXPOSE 8080
USER 65532:65532
ENTRYPOINT ["/nodewar"]
EOF
image="nodewar:$sha"
docker build -q --label nodewar.managed=true -t "$image" "$work"
options=(--read-only --cap-drop=ALL --security-opt=no-new-privileges --memory=192m --pids-limit=64 --log-opt max-size=5m --log-opt max-file=2)
healthy() {
  for i in {1..10}; do
    if curl --noproxy '*' -fs --max-time 2 "http://$1/" | grep -q 'id="root"'; then return 0; fi
    sleep 1
  done
  return 1
}
test_id=$(docker run -d --rm "${options[@]}" -p 127.0.0.1::8080 "$image")
test_addr=$(docker port "$test_id" 8080/tcp)
if ! healthy "$test_addr"; then
  docker stop -t 2 "$test_id" >/dev/null || true
  echo 'Candidate failed, live server unchanged' >&2
  exit 1
fi
docker stop -t 2 "$test_id" >/dev/null
old=$(docker inspect -f '{{.Image}}' nodewar)
new=$(docker image inspect -f '{{.Id}}' "$image")
if [[ "$old" == "$new" ]]; then echo 'Already running'; exit 0; fi
rollback() {
  trap - EXIT
  if docker container inspect nodewar >/dev/null 2>&1; then
    docker rm -f nodewar >/dev/null
  fi
  docker rename nodewar-previous nodewar
  docker start nodewar
  cleanup
  echo 'Deployment rolled back' >&2
  exit 1
}
docker rename nodewar nodewar-previous
trap rollback EXIT
docker stop -t 15 nodewar-previous >/dev/null
docker run -d --name nodewar --network nodewar-net --env-file /opt/nodewar/game.env --restart unless-stopped "${options[@]}" -p "$bind:$port:8080" "$image"
healthy "$bind:$port"
trap cleanup EXIT
docker rm nodewar-previous >/dev/null
echo "Running $sha"
# Retain the current and previous image. Do not prune unrelated Docker resources.
while read -r tag; do
  [[ $tag =~ ^nodewar:[0-9a-f]{40}$ ]] || continue
  id=$(docker image inspect -f '{{.Id}}' "$tag") || continue
  if [[ "$id" != "$old" && "$id" != "$new" ]]; then docker image rm "$tag" >/dev/null || true; fi
done < <(docker image ls --filter label=nodewar.managed=true --format '{{.Repository}}:{{.Tag}}')
