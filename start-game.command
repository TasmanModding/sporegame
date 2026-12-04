#!/bin/bash
# Double-click this on a Mac to start Tidal Cells.
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20 or newer is required. Install it from https://nodejs.org"
  read -n 1 -s -r -p "Press any key to close."
  exit 1
fi
echo "Starting Tidal Cells. Open http://localhost:3000 in your browser."
echo "Keep this window open while playing."
(sleep 1; open "http://localhost:3000") &
node server.mjs
