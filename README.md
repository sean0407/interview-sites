# 兩個官網（本機，尚未部署）

- `openwhy/`：應徵者版「OpenWhy」，本機 http://127.0.0.1:4401/
- `opensaid/`：企業面試官版「OpenSaid」，本機 http://127.0.0.1:4402/

兩個網站的內容與設計各自獨立。只有「開放時通知我」共用 `notify/` 的程式；資料庫、密鑰、部署設定各站一份，名單不互通。名稱、價格、網址在各自的 `src/data/site.ts`；設計說明在各自的 `DESIGN.md`。官網只放英文名。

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
| `node tools/layout.mjs` | 320 與 375 手機寬度（正常、長內容、按過按鈕之後）；標題在 320 到 1920 都沒有斷在詞中間；首頁的按鈕和連結沒有被蓋住 |
| `node tools/slow-fonts.mjs <url>` | 字型很慢時不報錯 |
| 在產品 repo 裡 `node <這個 repo>/tools/product-shots/shoot.ts`，再回來 `node tools/product-shots/encode.mjs` | 產品改版後重拍 OpenSaid 的產品畫面。要先裝好 Google Chrome 和兩邊的套件；會在產品 repo 留下不進版控的 `shots/` 和 `.next/`。資料全是虛構的，AI 回覆和收音是預先寫好的，其餘是產品真正的頁面。`out/` 裡用到的檔案複製到 `opensaid/public/shots/`，尺寸變了要一起改 `site.ts` |

單元測試也會核對網站說的話：價格各站只寫一次，和產品收款一致；已經查出不符合產品的說法不能再出現。產品功能改了，先改網站文字，再改測試。

OpenSaid 的產品畫面在 `opensaid/public/shots/`；OpenWhy 的 App 畫面還沒拍，要拍什麼見 `openwhy/DESIGN.md`。

## 開放時通知我（notify/）

| 指令（在 `notify/`） | 做什麼 |
|---|---|
| `npm install && npm run dev` | 先建置兩站，再用這個開 4401、4402：含後端與本機資料庫，資料是假的，關掉就清 |
| `npm test` | 後端與真瀏覽器測試 |
| `NOTIFY_ADMIN_URL=… node admin.mjs openwhy count` | 看人數；`export <檔案>` 匯出名單，用完請刪 |
| `NOTIFY_ADMIN_URL=… node admin.mjs openwhy notified <寄完的名單檔>` | **通知寄完一定要跑**：標記已通知，30 天後才會自動刪 |
| `node --test test/sweep.test.mjs` | 用本機資料庫檢查每天自動刪除：到期的刪、沒到期的留、刪到一半失敗下次接著刪 |
| `NOTIFY_TEST_URL=… node sweep-check.mjs openwhy now` | 同一個檢查，跑在測試網站的資料庫（用擁有者的身分呼叫，不經過排程）；沒標成測試用、或有 example.com 以外的 Email 就不跑 |
| `NOTIFY_TEST_URL=… node sweep-check.mjs openwhy plant`，隔天 `seen` | 放假資料，看凌晨三點的排程有沒有真的來刪（隔天之內要看） |
| `node ready.mjs openwhy` | 公開前檢查：說明沒填完、還在用測試金鑰就不通過 |

`npm run serve` 只有靜態頁，登記會顯示「暫時收不到」。說明內容改了，要一起換 `notify/web/notice.js` 的日期。

## 上線前

0. 填 `src/data/site.ts` 的 `privacy`（收集者名稱、聯絡信箱），個資說明給法務看過，`node notify/ready.mjs <站>` 通過（`wrangler deploy` 會自動重建並檢查，沒過就停）。
   Neon 帳號要用 SQL 建立（見 `notify/schema.sql`），復原備份保留期設 7 天以內。「每分鐘 5 次」用 Durable Object 計數；Cloudflare 內建的 ratelimits 線上實測擋不住，不要換回去。
   測試網站：`PUBLIC_TURNSTILE_KEY=… npx wrangler deploy -c wrangler.<站>.jsonc --env test`，只收 example.com。第一次部署要帶 `--secrets-file`（`DATABASE_URL`、`TURNSTILE_SECRET`），之後會沿用。

1. 確認 `src/data/site.ts` 的 `url`（canonical、分享圖、sitemap 都用它）。
2. 確認價格、「還不能下載／尚未開放註冊」等狀態文字仍然正確。
3. 第一次對外公開要先經負責人同意。

## 字型

原始檔不進 git，放在 `fonts-src/`（SIL OFL 授權，來源 github.com/google/fonts）：`goround.ttf`（Chiron GoRound TC）、`serif.ttf`（Noto Serif TC）、`sans.ttf`（Noto Sans TC）。沒有原始檔時會沿用 `public/fonts` 裡做好的字型；這時新增的字會顯示成系統字型。
