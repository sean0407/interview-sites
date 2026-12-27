#!/bin/bash
# 評分取證：bash tools/jury.sh <openwhy|opensaid> <埠> <第幾輪>。結果在該網站的 .jury/r<輪>/。
cd "$(dirname "$0")/../$1" || exit 1
out="$PWD/.jury/r$3"
mkdir -p "$out"
node ~/.claude/skills/jury/scripts/audit.mjs "http://127.0.0.1:$2/" >"$out/audit.txt" 2>&1
node ~/.claude/skills/jury/scripts/shoot.mjs "http://127.0.0.1:$2/" --crawl --nav --out "$out/shots" >"$out/shoot.log" 2>&1
echo "$1 第 $3 輪取證完成：$(grep -cE 'FAIL' "$out/audit.txt") 行提到 FAIL"
