#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
exec python3 -B stage4/present.py
