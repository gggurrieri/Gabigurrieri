#!/usr/bin/env bash
# Sirve sillones/ en http://localhost:8130
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
exec python3 -m http.server 8130 --directory "$DIR"
