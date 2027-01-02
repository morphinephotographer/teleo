#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
swiftc Sources/TeleoDesktop/ScriptExport.swift scripts/test-export.swift -o "$stage/test-export"
"$stage/test-export"
