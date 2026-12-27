# 兩個官網（本機，尚未部署）

- `youdi/`：應徵者版（暫名「有底」）。
- `yuanhua/`：企業面試官版（暫名「原話」）。

兩個網站各自獨立，不共用程式、資料或追蹤。名稱、價格、網址都在各自的 `src/data/site.ts`，改名只改那裡；設計說明在各自的 `DESIGN.md`。

```bash
cd youdi && npm install && npm run build && npm run serve
```

字型原始檔不進 git，放在 `fonts-src/`（SIL OFL 授權，來源 github.com/google/fonts）：`goround.ttf`（Chiron GoRound TC）、`serif.ttf`（Noto Serif TC）、`sans.ttf`（Noto Sans TC）。沒有原始檔時會沿用 `public/fonts` 裡已經做好的字型；這時新增的字會顯示成系統字型。
