#!/bin/sh
# iOS 내역 내보내기(MoneyCheck/Helpers/TransactionCSV.swift)가 웹과 같은 CSV를 만드는지 확인한다 (docs/csv-export.md).
set -eu
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
swiftc -O -o "$OUT/csv-parity" "$ROOT/MoneyCheck/Helpers/TransactionCSV.swift" "$ROOT/tools/csv-export/main.swift"
"$OUT/csv-parity" "$ROOT/web/src/domain/fixtures"
