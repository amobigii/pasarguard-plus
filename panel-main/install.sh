#!/usr/bin/env bash
# Install PasarGuard from this source tree (or from the source given as the first argument).
exec bash "$(dirname "$0")/scripts/pasarguard.sh" install "$@"
