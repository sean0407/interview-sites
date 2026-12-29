// 拍官網要用的產品畫面。全部是虛構資料；資料庫是全新的本機 PGlite；AI 的回覆是下面寫死的；桌面 App 的外殼是假的（BRIDGE）。
// 執行：cd <產品 repo> && node <這個 repo>/tools/product-shots/shoot.ts，約 2 分半；加 ALL=1 會多拍其他頁。只裁切，不改色、不加字、不注入 CSS。
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const repo = process.cwd(), here = import.meta.dirname, out = join(here, "out"), full = join(here, "full");
mkdirSync(out, { recursive: true }); mkdirSync(full, { recursive: true });
const from = (p: string) => import(pathToFileURL(join(repo, p)).href);
const { openPages } = await from("scripts/pages-kit.ts");
const { openCompany } = await from("core/tenants.ts");
const { fixtures } = await from("tests/candidates-kit.ts");
const { BRIDGE } = await from("tests/pages/live.ts");

const COMPANY = "示範零售股份有限公司", JOB = "門市店長";
const ABOUT = "負責一家門市的營運：排班、訂貨、退貨與客訴處理，帶 6 位夥伴，包含新人訓練。\n需配合假日輪班。要能從退貨和庫存的數字找出問題，提出改善做法。";
const NOTICE = "我們會用你提供的履歷和面試內容，評估「門市店長」這個職缺。\n資料只給負責這個職缺的人和面試官看。應徵結束後 6 個月內刪除，除非你同意留用。";
const SKILLS = [
  { name: "找原因", description: "退貨、短缺或客訴變多時，先查清楚再動手改。", questions: ["上次店裡出問題，你第一個動作是什麼？", "你怎麼知道原因找對了？"], levels: ["說不出做法", "只有原則，沒有例子", "說得出怎麼查", "有實例，也說得出結果", "有實例，還改了做法不再發生"] },
  { name: "排班", description: "假日和臨時請假時，門市照樣開得了。", questions: ["最近一次是誰臨時請假？你怎麼補的？", "排下個月的班，你先看什麼？"], levels: ["說不出做法", "只靠大家互相幫忙", "說得出怎麼找人補", "有實例，平常就先準備備班的人", "有實例，還改了排班方式"] },
  { name: "帶新人", description: "讓新夥伴在一個月內能自己站櫃。", questions: ["最近帶的一位新人，第一週你教了什麼？", "他做錯時，你怎麼處理？"], levels: ["說不出做法", "只說自己很有耐心", "說得出教的順序", "有實例，也說得出新人學會了什麼", "有實例，還把教法寫下來給別人用"] },
  { name: "接客訴", description: "客人生氣時先處理好現場，再避免下次發生。", questions: ["客人在店裡大聲罵人，你怎麼處理？"], levels: ["說不出做法", "只有原則", "有做法", "有做法與實例", "有實例，還改了制度"] }
];
type Who = "candidate" | "interviewer";
const TALK: [Who, string, number, number][] = [
  ["interviewer", "上次店裡出問題，你第一個動作是什麼？", 8, 12],
  ["candidate", "那時候退貨一直變多。", 14, 17],
  ["candidate", "我把兩個月的退貨單全部攤開來對，有一半是尺寸買錯，所以先改尺寸說明。", 18, 27],
  ["interviewer", "最近一次是誰臨時請假？你怎麼補的？", 31, 35],
  ["candidate", "上週六。開店的人臨時不能來，我打給備班的，他半小時就到。", 38, 46],
  ["candidate", "我平常就先問好兩個可以備班的人。", 47, 51],
  ["interviewer", "客人在店裡大聲罵人，你怎麼處理？", 55, 59],
  ["candidate", "我先請他到旁邊坐，聽他講完，再告訴他還要等多久。", 62, 69]
];
const AI = { scores: [
  { skill: 1, score: 5, reason: "先對單據找出原因，再改尺寸說明。", quotes: [{ line: 3, text: "我把兩個月的退貨單全部攤開來對" }, { line: 3, text: "有一半是尺寸買錯，所以先改尺寸說明" }] },
  { skill: 2, score: 4, reason: "有實例，平常就先找好備班的人。", quotes: [{ line: 6, text: "我平常就先問好兩個可以備班的人" }] },
  { skill: 3, score: null, reason: "逐字稿裡沒有談到怎麼帶新人。", quotes: [] },
  { skill: 4, score: 3, reason: "有順序、有做法，沒有說到實例。", quotes: [{ line: 8, text: "我先請他到旁邊坐，聽他講完" }] }
] };

const { pages: t, problems, close } = await openPages();
try {
  const site = { tx: (run: any) => run(t.db), end: async () => {} }, f = fixtures(t.db);
  // 開通公司：網站沒有這一頁以外的路（註冊要收信），所以和產品的假資料一樣由資料庫擁有者建立
  const { tenant } = await openCompany(site, COMPANY, [
    { email: "admin@demo.test", name: "示範管理員", admin: true }, { email: "hr@demo.test", name: "人資", hire: true }, { email: "shop@demo.test", name: "店長" }
  ]);
  await f.add("quota_ledger", { tenant_id: tenant, kind: "trial", amount: 3 });

  const jar: Record<string, any> = {};
  for (const who of ["admin", "hr", "shop"]) { const p = await t.as(`${who}@demo.test`); jar[who] = await p.context().storageState(); await p.context().close(); }
  /** 兩倍密度、淺色的視窗。 */
  const view = async (who: string | null, width: number, height: number, path: string, init?: string) => {
    const ctx = await t.browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: "light", locale: "zh-TW", timezoneId: "Asia/Taipei", ...(who && { storageState: jar[who] }) });
    const page = await ctx.newPage();
    page.on("dialog", (d: any) => void d.accept());
    if (init) await page.addInitScript(init);
    page.setDefaultTimeout(20000);
    await page.goto(path.startsWith("http") ? path : t.base + path);
    await page.locator("h1").waitFor();
    await page.waitForLoadState("networkidle").catch(() => {});
    return page;
  };
  const sizes = async (who: string | null, name: string, path: string) => { for (const [w, h] of [[1180, 800], [390, 780]] as const) { const p = await view(who, w, h, path); await p.screenshot({ path: `${full}/${name}-${w}.png`, fullPage: true }); await p.context().close(); } };
  const btn = (p: any, name: string | RegExp) => p.getByRole("button", { name, exact: typeof name === "string" });
  const until = async (what: string, ok: () => Promise<boolean>) => { for (let i = 0; !(await ok()); i++) { assert.ok(i < 150, `等不到：${what}`); await new Promise((r) => setTimeout(r, 100)); } };
  const calm = async (p: any) => { await p.evaluate(() => (document.activeElement as HTMLElement)?.blur()); await p.mouse.move(2, 2); await p.waitForTimeout(400); };
  /** 裁一塊：只認視窗裡看得到的位置（css 點）。 */
  const cut = async (p: any, name: string, b: { x: number; y: number; w: number; h: number }) => p.screenshot({ path: `${out}/${name}.png`, clip: { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.w), height: Math.round(b.h) } });
  const at = (l: any) => l.evaluate((e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right }; });

  // ---- 空的畫面（給「產品自己的問題」看） ----
  await sizes("hr", "empty-jobs", "/"); await sizes("hr", "empty-candidates", "/candidates"); await sizes("shop", "empty-interviews", "/interviews");

  // ---- 職缺、AI 擬題 ----
  const hr = await view("hr", 1180, 800, "/jobs/new");
  await hr.getByLabel("職缺名稱").fill(JOB); await hr.getByLabel("職缺內容").fill(ABOUT);
  await sizes("hr", "job-new", "/jobs/new");
  await btn(hr, "建立職缺").click(); await hr.waitForURL(/\/jobs\/[0-9a-f-]{36}$/);
  const jobUrl = hr.url(), job = jobUrl.split("/").pop()!;
  await sizes("hr", "job-before-ai", `/jobs/${job}`);
  t.answer("standard", { skills: SKILLS });
  for (const [name, w] of [["wide", 724], ["phone", 390], ["1100", 1100]] as const) {
    const p = await view("hr", w, 760, `/jobs/${job}`);
    await btn(p, "用 AI 產生草稿").click();
    await p.getByText("AI 草稿已填入，還沒有儲存").waitFor(); await p.waitForTimeout(500); await calm(p);
    await p.screenshot({ path: `${full}/draft-${name}.png`, fullPage: true });
    const g = p.getByRole("group", { name: /^能力 1/ }), card = p.locator("section", { has: p.getByRole("heading", { name: "評分標準" }) });
    const row = (label: RegExp) => g.getByLabel(label).locator("xpath=.."), bar = btn(p, "定案").locator("xpath=../../..");
    /** 視窗高度剛好讓固定在底部的那一條接在 last 下面，再裁 first 到視窗底。 */
    const frame = async (file: string, first: any, last: any) => {
      await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(200);
      const high = Math.ceil((await at(last)).b - (await at(first)).y + 14 + (await at(bar)).h + 30);
      await p.setViewportSize({ width: w, height: high });
      await first.evaluate((e: Element) => scrollBy(0, e.getBoundingClientRect().top - 30)); await p.waitForTimeout(400); await calm(p);
      const c = await at(card), y = Math.round((await at(first)).y) - (file === "draft-wide" ? 11 : 14);
      await p.screenshot({ path: `${full}/${file}-view.png` });
      await cut(p, file, { x: c.x + 1, y, w: c.w - 2, h: high - y });
    };
    if (name === "wide") { await frame("draft-wide", g.getByRole("heading").first(), row(/^題目 2/)); await frame("draft2-wide", row(/^題目 2/), row(/^2 分/)); }
    if (name === "phone") await frame("draft-phone", row(/^題目 1/), row(/^題目 2/));
    await p.context().close();
  }
  await hr.reload(); await btn(hr, "用 AI 產生草稿").click(); await hr.getByText("AI 草稿已填入").waitFor();
  await btn(hr, "儲存草稿").click(); await until("存好", async () => (await t.db("select 1 from iv.skills where tenant_id = $1", [tenant])).length === 4);
  await hr.getByText(/都已儲存；都填好了，可以定案/).waitFor(); await btn(hr, "定案").click();
  await until("定案", async () => (await t.db("select 1 from iv.standards where tenant_id = $1 and status = 'final'", [tenant])).length === 1);
  await hr.getByText("已定案").first().waitFor();
  await hr.getByLabel("目前狀態").selectOption({ label: "招募中" }).catch(async () => { await hr.getByLabel("目前狀態").selectOption("open"); });
  await btn(hr, "更新狀態").click(); await until("招募中", async () => (await t.db("select status from iv.jobs where id = $1", [job]))[0]!.status === "open");
  for (const [name, w] of [["wide", 790], ["phone", 390]] as const) {
    const p = await view("hr", w, 1400, `/jobs/${job}`);
    await p.locator("summary", { hasText: "1. 找原因" }).click(); await calm(p);
    await p.screenshot({ path: `${full}/standard-${name}.png`, fullPage: true });
    const read = p.locator("details", { has: p.locator("summary", { hasText: "1. 找原因" }) }).last(), q = read.getByRole("heading", { name: "題目" });
    await q.evaluate((e: Element) => scrollBy(0, e.getBoundingClientRect().top - 100)); await p.waitForTimeout(200);
    const a = await at(q), b = await at(read.locator("li", { hasText: "5 分" }).last());
    await cut(p, `standard-${name}`, { x: a.x - 16, y: a.y - 14, w: name === "wide" ? 400 : 356, h: b.b - a.y + 28 });
    await p.context().close();
  }

  // ---- 告知、應徵者、指派 ----
  const admin = await view("admin", 1180, 800, "/candidates/notice");
  await admin.getByLabel("告知內容").fill(NOTICE); await admin.getByLabel("備份保留天數").fill("7"); await admin.getByLabel(/聯絡 ?Email/).fill("hr@example.com");
  await btn(admin, "發布新版本").click(); await until("告知", async () => (await t.db("select 1 from iv.notices where tenant_id = $1 and published_at is not null", [tenant])).length === 1);
  const add = async (name: string, email: string) => {
    await hr.goto(`${t.base}/candidates/new`);
    await hr.getByLabel("姓名").fill(name); await hr.getByLabel("Email").fill(email); await btn(hr, "新增應徵者").click();
    await hr.waitForURL(/\/candidates\/[0-9a-f-]{36}$/);
    const id = hr.url().split("/").pop()!;
    for (const [n, who] of [["人資", "hr@demo.test"], ["店長", "shop@demo.test"]].entries()) {
      await hr.getByLabel("面試官").selectOption({ label: `${who[0]}（${who[1]}）` }); await btn(hr, "指派").click();
      await until("指派", async () => (await t.db("select 1 from iv.assignments where candidate_id = $1", [id])).length === n + 1); await hr.waitForTimeout(300);
    }
    await btn(hr, "產生應徵者連結").click();
    const url = await hr.getByLabel(/新的連結/).inputValue();
    return { id, url };
  };
  const lin = await add("林示範", "lin@example.com"), chen = await add("陳範例", "chen@example.com");

  // ---- 應徵者自己的頁面 ----
  for (const [name, w, h] of [["wide", 900, 760], ["phone", 390, 900]] as const) {
    const p = await view(null, w, h, lin.url);
    if (name === "wide") await p.screenshot({ path: `${full}/consent-first-${name}.png`, fullPage: true });
    if (name === "wide") for (const i of ["transcript", "ai_score"]) await p.locator(`input[name=${i}]`).check();
    else { for (const i of ["transcript", "ai_score", "keep"]) await p.locator(`input[name=${i}]`).uncheck(); for (const i of ["transcript", "ai_score"]) await p.locator(`input[name=${i}]`).check(); }
    await calm(p); await p.screenshot({ path: `${full}/consent-${name}.png`, fullPage: true });
    if (name === "phone") {
      await btn(p, "送出我的選擇").click();
      await until("同意", async () => (await t.db("select 1 from iv.consents where candidate_id = $1", [lin.id])).length === 3);
      await p.waitForTimeout(600); await calm(p);
      await p.screenshot({ path: `${full}/consent-sent-${name}.png`, fullPage: true });
      // 送出後再打開同一個連結：勾選和「目前的狀態」都是公司那邊記下的
      for (const [size, width] of [["wide", 900], ["phone", 390]] as const) {
        const q = await view(null, width, 1100, lin.url); await calm(q);
        await q.screenshot({ path: `${full}/consent-sent-${size}.png`, fullPage: true });
        const pick = (i: string) => q.locator(`input[name=${i}]`).locator("xpath=../.."), first = pick("transcript");
        await first.evaluate((e: Element) => scrollBy(0, e.getBoundingClientRect().top - 60)); await q.waitForTimeout(300);
        const c = await at(q.locator("#choices")), y = (await at(first)).y - 14;
        const end = size === "wide" ? (await at(pick("keep"))).b + 14 : (await at(pick("ai_score").getByText(/^不同意的話/))).y - 2;
        await cut(q, `consent-${size}`, { x: c.x + 1, y, w: c.w - 2, h: end - y });
        await q.context().close();
      }
    }
    await p.context().close();
  }

  // ---- 安排面試，店長用 App 收音 ----
  const plan = async (name: string) => { await hr.goto(`${t.base}/interviews`); await hr.getByLabel("應徵者").selectOption({ label: `${name}（${JOB}）` }); await btn(hr, "安排面試").click(); await hr.waitForURL(/\/interviews\/[0-9a-f-]{36}$/); return hr.url().split("/").pop()!; };
  const one = await plan("林示範"), two = await plan("陳範例");
  // 登入 App 走真的流程：允許頁、代碼、裝置憑證
  const verifier = randomBytes(32).toString("base64url"), challenge = createHash("sha256").update(verifier).digest("base64url");
  const shop = await view("shop", 1180, 800, `/interviews/device?challenge=${challenge}&state=demo`);
  await shop.screenshot({ path: `${full}/device.png`, fullPage: true });
  await btn(shop, "數字一樣，允許登入").click();
  const link = await shop.getByRole("link", { name: "打開 OpenSaid" }).getAttribute("href");
  const desk = async (path: string, body: object, token = "") => { const r = await fetch(`${t.base}/api/desk/${path}`, { method: "POST", headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) }); assert.ok(r.ok, `${path} ${r.status} ${r.ok ? "" : await r.text()}`); return r; };
  const { token } = await (await desk("token", { code: new URL(link!).searchParams.get("code"), verifier, system: "macOS" })).json() as { token: string };
  const cookie = /^iv_session=([^;]+)/.exec((await desk("session", {}, token)).headers.get("set-cookie")!)![1]!;
  jar.app = { cookies: [{ name: "iv_session", value: cookie, domain: "127.0.0.1", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] };
  const lines = TALK.map(([speaker, text, a, b]) => ({ client_id: randomUUID(), speaker, text, start_ms: a * 1000, end_ms: b * 1000 }));
  { const p = await view("app", 1100, 760, `/interviews/${one}`, BRIDGE); await btn(p, "開始收音").waitFor(); await calm(p); await p.screenshot({ path: `${full}/live-before.png` }); await p.context().close(); }
  await desk(`interviews/${one}/start`, { mode: "room" }, token);
  await desk(`interviews/${one}/lines`, { lines: lines.slice(0, 5) }, token);
  for (const [name, w, h] of [["1100", 1100, 760], ["wide", 650, 760], ["phone", 390, 700]] as const) {
    const p = await view("app", w, h, `/interviews/${one}`, BRIDGE);
    const push = (m: object) => p.evaluate((x: any) => (window as any).app.push(x), m);
    await push({ interview: one, phase: "listening", speaking: "candidate", lines: lines.slice(0, 5).map((l) => ({ ...l, saved: true })) });
    await push({ partial: "我平常就先問好兩個可以" });
    await btn(p, "停止收音").waitFor(); await p.waitForTimeout(1200); await calm(p);
    await p.screenshot({ path: `${full}/live-${name}-view.png` });
    if (name !== "1100") {
      const y = Math.round((await at(p.locator(`[data-line="${lines[name === "wide" ? 1 : 2]!.client_id}"]`))).y) - 5;
      await cut(p, `live-${name}`, { x: 0, y, w, h: h - y });
    }
    await p.setViewportSize({ width: w, height: 1200 }); await p.waitForTimeout(500);
    await p.screenshot({ path: `${full}/live-${name}.png`, fullPage: true });
    await p.context().close();
  }
  await desk(`interviews/${one}/lines`, { lines: lines.slice(5) }, token);
  await desk(`interviews/${one}/end`, {}, token);

  // ---- 陳範例：沒有同意，手動記錄 ----
  await shop.goto(`${t.base}/interviews/${two}`); await btn(shop, "改用手動記錄").click(); await btn(shop, "結束面試").click(); await btn(shop, "確定結束").click();
  await until("手動結束", async () => (await t.db("select status from iv.interviews where id = $1", [two]))[0]!.status === "ended");

  // ---- 評分：每個人在自己的畫面交分 ----
  const score = async (p: any, id: string, rows: [string, string][]) => {
    await p.goto(`${t.base}/scores/${id}`);
    for (const [i, [s, why]] of rows.entries()) { const g = p.getByRole("group", { name: new RegExp(`^能力 ${i + 1}`) }); await g.getByLabel(/^分數/).selectOption(s); await g.getByLabel(/^理由/).fill(why); }
    if (p === hr && id === one) await p.screenshot({ path: `${full}/score-write.png`, fullPage: true });
    await btn(p, "交分").click(); await p.getByRole("region", { name: "其他面試官" }).waitFor();
  };
  await sizes("hr", "score-blank", `/scores/${one}`);
  await score(shop, one, [["5", "先對單據再改說明，做法很完整。"], ["4", "臨時缺人，半小時就補上。"], ["none", "這場沒問到。"], ["4", "先安撫，再說清楚要等多久。"]]);
  await score(hr, one, [["3", "說得出怎麼查，但沒說後來有沒有再發生。"], ["4", "有實例，平常就有備班的人。"], ["none", "這場沒問到。"], ["3", "有做法，沒有實例。"]]);
  await score(shop, two, [["3", "知道要先看紀錄。"], ["3", "說得出怎麼找人補。"], ["3", "說得出教的順序。"], ["3", "有做法。"]]);
  await score(hr, two, [["3", "說得出怎麼查，例子不完整。"], ["3", "有做法，沒有實例。"], ["4", "有帶過一位新人的例子。"], ["2", "只有原則。"]]);
  t.answer("score", AI);
  await hr.goto(`${t.base}/scores/${one}`); await btn(hr, /^請 ?AI/).click();
  await hr.getByText("逐字稿裡沒有談到怎麼帶新人").waitFor();
  // 只拍「找原因」這一項：人資自己（我）和店長並排，AI 參考在下面
  for (const [name, w] of [["wide", 1180], ["phone", 390]] as const) {
    const p = await view("hr", w, 1600, `/scores/${one}`);
    await p.screenshot({ path: `${full}/score-${name}.png`, fullPage: true });
    const head = p.getByRole("region", { name: "各項能力的分數" }).getByRole("heading", { name: "能力 1：找原因" }), all = head.locator("xpath=..");
    assert.equal(await all.getByRole("group").count(), 3);
    await head.evaluate((e: Element) => scrollBy(0, e.getBoundingClientRect().top - 100)); await p.waitForTimeout(200);
    const a = await at(head), b = await at(all);
    await cut(p, `score-${name}`, { x: b.x - 16, y: a.y - 10, w: b.w + 32, h: b.b - a.y + 24 });
    await p.context().close();
  }
  for (const [name, w] of [["wide", 390], ["phone", 390]] as const) {
    const p = await view("hr", w, 1200, `/compare/${job}`);
    await p.screenshot({ path: `${full}/compare-${name}.png`, fullPage: true });
    const table = p.getByRole("table").first(); await table.evaluate((e: Element) => scrollBy(0, e.getBoundingClientRect().top - 100)); await p.waitForTimeout(200);
    const a = await at(table); await cut(p, `compare-${name}`, { x: a.x - 16, y: a.y - 10, w: a.w + 32, h: a.h + 20 });
    await p.context().close();
  }
  // ---- 其他頁，只給判斷用 ----
  if (process.env.ALL) for (const [who, name, path] of [["hr", "jobs", "/"], ["hr", "job-final", `/jobs/${job}`], ["hr", "candidates", "/candidates"], ["hr", "candidate", `/candidates/${lin.id}`], ["shop", "interviews", "/interviews"], ["shop", "scores", "/scores"], ["hr", "compare-full", `/compare/${job}`], ["hr", "decide", `/compare/${job}/${lin.id}`], ["admin", "members", "/members"], ["admin", "pay", "/pay"], [null, "login", "/login"], [null, "signup", "/signup"], [null, "gone", "/c/nothing-here-nothing-here-0000"]] as const) await sizes(who, name, path).catch((e) => console.log("skip", name, String(e).slice(0, 200)));
  console.log("problems", [...new Set(problems as string[])].slice(0, 10));
} finally { await close(); }
