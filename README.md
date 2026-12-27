# 兩個官網（本機，尚未部署）

- `openwhy/`：應徵者版「OpenWhy」，本機 http://127.0.0.1:4401/
- `opensaid/`：企業面試官版「OpenSaid」，本機 http://127.0.0.1:4402/

兩個網站各自獨立，不共用程式、資料或追蹤。名稱、價格、網址在各自的 `src/data/site.ts`；設計說明在各自的 `DESIGN.md`。官網只放英文名。

```bash
cd openwhy && npm install && npm run build && npm run serve
```

## 檢查（兩個網站都開著時）

| 指令 | 檢查什麼 |
|---|---|
| `bash tools/build.sh` | 單元測試、建置、重做分享圖 |
| `node tools/interact.mjs` | 互動，含減少動態與沒有 JavaScript |
| `node tools/head.mjs <url> <資料夾>` | 頁首、選單、換頁（Chrome 與 Safari 核心） |
| `node tools/look.mjs <url> <資料夾>` | 溢出、擠扁、報錯，逐屏截圖 |
| `node tools/slow-fonts.mjs <url>` | 字型很慢時不報錯 |

## 上線前

1. 買網域（openwhy.ai、opensaid.ai 還沒買；商標初查結果在 openiv 專案的規格裡），再確認 `src/data/site.ts` 的 `url`（canonical、分享圖、sitemap 都用它）。
2. 確認價格、「還不能下載／尚未開放註冊」等狀態文字仍然正確。
3. 第一次對外公開要先經 Sean 同意。

## 字型

原始檔不進 git，放在 `fonts-src/`（SIL OFL 授權，來源 github.com/google/fonts）：`goround.ttf`（Chiron GoRound TC）、`serif.ttf`（Noto Serif TC）、`sans.ttf`（Noto Sans TC）。沒有原始檔時會沿用 `public/fonts` 裡做好的字型；這時新增的字會顯示成系統字型。
- `node tools/layout.mjs`：320 與 375 手機寬度檢查（正常、長內容、按過按鈕之後）。
