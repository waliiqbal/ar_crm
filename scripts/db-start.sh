#!/usr/bin/env bash
# Starts a local MongoDB as a single-node replica set (needed for transactions).
# Runs on port 27018 with data kept in ./.data so it never touches a system MongoDB.
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${MONGO_PORT:-27018}"
mkdir -p .data/db

if mongosh --quiet --port "$PORT" --eval 'db.runCommand({ping:1}).ok' >/dev/null 2>&1; then
  echo "MongoDB already running on port $PORT"
else
  mongod --replSet rs0 --port "$PORT" --bind_ip 127.0.0.1 --dbpath .data/db \
    --fork --logpath .data/mongod.log >/dev/null
  echo "Started MongoDB on port $PORT"
fi

mongosh --quiet --port "$PORT" --eval "
try { rs.status(); print('Replica set ready'); }
catch (e) {
  rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:$PORT' }] });
  print('Replica set initiated');
}"
