#!/bin/bash
set -eu
cd "$(dirname "$0")"
if ! curl -fsS --max-time 2 http://127.0.0.1:8787/health >/dev/null 2>&1; then
  nohup python server.py > board.log 2>&1 </dev/null &
fi
