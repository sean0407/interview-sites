#!/bin/bash
# 測試並建置兩個網站；分享圖用建好的頁面拍，所以會再建一次。兩個網站同時跑。
# 需要先開好：openwhy 在 4401、opensaid 在 4402（見 README）。
cd "$(dirname "$0")/.." || exit 1
one() {
  cd "$1" || exit 1
  npm test >".build.log" 2>&1 || { cat .build.log; exit 1; }
  grep -E 'pass [0-9]|fail [0-9]' .build.log
  npm run build >".build.log" 2>&1 || { cat .build.log; exit 1; }
  node ~/.claude/skills/awwwards/scripts/og.mjs "http://127.0.0.1:$2/" --out public/og.png >/dev/null || exit 1
  npm run build >".build.log" 2>&1 || { cat .build.log; exit 1; }
  echo "$1 建置完成"
}
one openwhy 4401 & a=$!
one opensaid 4402 & b=$!
wait $a && wait $b
