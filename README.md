<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/banner-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/banner-light.svg">
  <img alt="Antigravity Holiday Frost — Permanent Seasonal Touches Plugin" src="./assets/banner-dark.svg" width="100%">
</picture>

<br />

<h3>永久留存 Antigravity 原版「節慶點綴（Seasonal Touches）」結霜與飄雪特效</h3>

<p>
  突破 <strong>1 月 1 日到期鎖定</strong>，未來官方移除也能無縫接手 ·
  <strong>零二進位修改</strong> · <strong>零外部 npm 依賴</strong> · <strong>零左側欄干擾</strong>
</p>

<p>
  <a href="https://github.com/Superboy234/antigravity-holiday-frost/releases/latest">
    <img src="https://img.shields.io/github/v/release/Superboy234/antigravity-holiday-frost?style=for-the-badge&color=38BDF8&labelColor=0F172A" alt="Latest Release">
  </a>
  <a href="https://nodejs.org/">
    <img src="https://img.shields.io/badge/Node.js-%E2%89%A5%2022.13-339933?style=for-the-badge&logo=node.js&logoColor=white&labelColor=0F172A" alt="Node.js >= 22.13">
  </a>
  <img src="https://img.shields.io/badge/Dependencies-0%20External-2DD4BF?style=for-the-badge&labelColor=0F172A" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/Idle%20CPU-0%25%20(fs.watch)-A78BFA?style=for-the-badge&labelColor=0F172A" alt="0% Idle CPU">
  <img src="https://img.shields.io/badge/Tests-27%2F27%20Passing-22C55E?style=for-the-badge&labelColor=0F172A" alt="27/27 Tests Passing">
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-FBBF24?style=for-the-badge&labelColor=0F172A" alt="MIT License">
  </a>
</p>

<p>
  <a href="#-專案簡介">專案簡介</a> •
  <a href="#-介面與互動預覽">介面預覽</a> •
  <a href="#-核心能力矩陣">功能矩陣</a> •
  <a href="#-極簡輕量效能架構">效能實測</a> •
  <a href="#-快速安裝">快速安裝</a> •
  <a href="#-安全模型與預設檔匯出入">安全防禦</a> •
  <a href="#-架構總覽與目錄結構">系統架構</a> •
  <a href="#-設定檔參考">設定參考</a>
</p>

</div>

---

## 📖 專案簡介

**Antigravity Holiday Frost** 是一款 100% Clean-Room、零外部依賴的 Antigravity App 外掛，旨在完整保留並延續 Antigravity 原生限時彩蛋 **「節慶點綴（Seasonal Touches）」** 的角落冰晶結霜與頂部飄雪積雪物理引擎。

與修改二進位檔或注入側欄按鈕的侵入式工具不同，本專案採用與 `antigravity-codex-theme` 同款的**零側欄干擾架構**：

- **絕不修改原生執行檔或 `app.asar`**：透過 OS 靜默常駐守護程式（Windows `HKCU\...\Run` + 靜默 `.vbs` / macOS LaunchAgent / Linux systemd user）共用 Antigravity 本地 CDP 埠熱注入。
- **零左側對話欄佔用**：安裝後不污染對話列表，只在系統設定側邊欄新增與 `Codex 主题`、`用量与分析` 像素級對齊的 **`節慶點綴`** 分頁。
- **預設智慧退讓（`nativeBehavior: "yield"`）**：官方活動期間若原版特效開啟則自動退讓不重疊；1 月 1 日到期或新版移除時立即無縫接手。
- **全管線極簡輕量**：4-Bucket 批次繪製、視窗失焦自動休眠、OS `fs.watch` 零空轉輪詢與頂層分離式 DOM 監聽，穩態背景 CPU 實測 **`0 ms`**。

---

## 🖼️ 介面與互動預覽

<div align="center">
  <img src="./assets/showcase-preview.svg" alt="Antigravity Holiday Frost Native Settings UI & Level-2 Drawer Preview" width="100%">
</div>

<br />

| 設計區塊 | 體驗細節 |
| --- | --- |
| **常駐 1:1 即時預覽框** | 內嵌於設定頁頂端且調整參數時不閃爍重繪；可直接在預覽輸入框打字實測體溫融霜、按 `Enter` 體驗雪爆、點擊「雪崩」按鈕，並獨立切換「跟隨介面 / 深色 / 淺色」背景檢視對比度。 |
| **上方：官方裝飾存檔** | 採雙欄格位收納官方推出過的節日裝飾（目前已收錄 `2026 冬日結霜 1:1`），並**預留未來官方節日擴充槽位**；點擊卡片直接在正下方原地展開二級自訂抽屜。 |
| **下方：自創主題收納區** | 預設折疊不干擾主視覺，展開後提供 6 款擴充主題（春節紅金、春櫻落英、玫瑰星語、極光霜雪、萬聖幽霧、暖冬星芒），點擊同樣套用並就地展開二級自訂抽屜。 |
| **原地展開二級自訂抽屜** | 分三大分頁：**RGB 與漸層**（三色自選、單色／線性／放射／流光彩虹、角度 `0°–360°`、流動速度）、**樣式與速度**（4 種角落樣式、3 種佈局、7 種粒子形狀、3 種堆積樣式、全套物理滑桿）、**互動與共存**。 |
| **原生雙色與 Codex 對齊** | 完整 Light / Dark 雙套色票（含預覽工具列與右鍵快捷選單獨立隔離變數）；自動偵測 `Codex 主题` 的 `.surface-composer` `padding: 1px`，消除原生 `5px` 懸空偏移達成 `0px` 貼合。 |

---

## ✨ 核心能力矩陣

| 能力維度 | 原版 Antigravity Seasonal Touches | Antigravity Holiday Frost (`v1.6.0`) |
| --- | --- | --- |
| **有效期限制** | 僅限節慶期間（1/1 到期移除） | **永久留存**，全年可用且可於官方到期後無縫接手 |
| **角落冰晶結霜層** | 右上 100% + 左下 36% 霜霧／微粒／深度 2 霜蕨／冰緣 | **1:1 完整保留**，另增 4 種角落樣式與 3 種角落佈局 |
| **頂部飄雪與積雪脊** | 隨 `Ctx %` 動態調整雪量、三頻積雪脊、高斯微丘 | **1:1 完整保留**，另增 7 種粒子形狀與 3 種堆積樣式 |
| **打字體溫融霜與物理互動** | 0 → 24 字平滑融霜、揚雪 5 顆、送出雪爆 22 顆、壓縮雪崩 28 顆 | **1:1 完整保留**，全項目皆可在設定頁單獨開關微調 |
| **配色與漸層自訂** | 固定冬日冰藍 | **自由三色 RGB + 線性／放射／流光彩虹漸層**（可調角度與流速） |
| **設定檔分享與備份** | 無 | **硬化純資料 JSON 導出／導入／複製**（防原型污染與注入） |
| **線上維護與熱更新** | 隨 App 整體發版 | **0.3 秒 OS 事件熱重載** + 設定頁內建「檢查更新／一鍵更新」 |
| **跨平台試玩與延伸** | 僅限 Antigravity App | 附獨立瀏覽器 [`demo/index.html`](./demo/index.html) 與油猴腳本 [`holiday-frost.user.js`](./userscript/holiday-frost.user.js) |

---

## ⚡ 極簡輕量效能架構

<div align="center">
  <img src="./assets/perf-architecture.svg" alt="v1.6.0 Ultra-Lightweight Performance Metrics" width="100%">
</div>

<br />

在 `v1.6.0` 中，我們對 Canvas 渲染、背景守護進程與前端 DOM 監聽進行了全鏈路剖析與重構：

| 效能熱點 | 優化前（`v1.5.0`） | 優化後（`v1.6.0`） | 實測改善 |
| --- | --- | --- | --- |
| **雪花粒子繪製（滿載 ~41 顆）** | 逐粒呼叫 `ctx.fill()`（~42 draw calls/幀） | **4-Bucket 透明度分桶合併繪製**（≤ 5 draw calls/幀） | Draw calls **降低 ~8×**，單幀 **`0.02 ms`** |
| **靜態配色每幀物件分配** | 每幀執行 `normalizeConfig` 與物件組裝 | 控制器層 `cachedVisuals` 快取 + 實例 `_buckets` 重用 | 靜止配色每幀 **0 次 GC 分配** |
| **霜層快取與幾何生成** | 24-slot LRU 且無條件生成全部幾何 | **8-slot 精簡 LRU** + 依 `cornerStyle` 按需懶建立 | 跳過未使用星芒／微粒計算 |
| **背景視窗耗電** | 僅在 `document.hidden` 時暫停 | 新增 `window.blur` / `focus` 失焦即休眠 + `68ms` 省電基準幀 | 視窗失焦時 **0% GPU/CPU** |
| **背景守護檔案監聽** | 每秒 4 次 `fs.statSync`（日均 345,600 次 syscall） | **OS 原生 `fs.watch`** 事件驅動 + 220–280ms debounce | 閒置 **0 次/秒 SSD 輪詢**，穩態 CPU **`0 ms`** |
| **CDP 目標掃描與組裝** | 每 4 秒無條件讀檔重組 ~125 KB bundle | **Lazy Bundle Build** + 已連線降頻 `15s` / 斷線指數退避 | 已連線時 **0 磁碟讀取與記憶體配置** |
| **前端 DOM 監聽開銷** | `document.body` 全樹 `subtree + attributes` | **頂層 2 節點屬性監聽** + `childList` 過濾純文字節點 + `WeakMap` 快取 | AI 串流打字時 **零 Reflow / 零掃描** |

---

## 🚀 快速安裝

> **系統需求**：**Node.js ≥ 22.13.0**（原生內建 `WebSocket` 與 `fs.watch`，完全不需要 `npm install`）。

### 方式 1：Git Clone 安裝（推薦，支援設定頁內一鍵檢查與套用更新）

```bash
git clone https://github.com/Superboy234/antigravity-holiday-frost.git
cd antigravity-holiday-frost

# 註冊 OS 靜默開機自啟動並立即注入（不佔左側對話欄）
npm run install:plugin

# 檢視守護程式 PID、自啟動狀態與 CDP 端點
npm run status
```

### 方式 2：從 GitHub Release 直接下載（免 Git）

前往 [**Latest Release**](https://github.com/Superboy234/antigravity-holiday-frost/releases/latest) 下載 `antigravity-holiday-frost-v1.6.0.zip`（附 `SHA256SUMS.txt` 校驗檔），解壓後於目錄執行：

```bash
npm run install:plugin
```

> **與 `antigravity-codex-theme` 共用 CDP 埠**：若你已安裝 `antigravity-codex-theme` 或已在 `~/.antigravity/argv.json` 開啟 `remote-debugging-port`，本外掛會自動讀取 `DevToolsActivePort` 共用本地埠，無須重啟 Antigravity，且設定分頁與輸入框雪脊均已像素級對齊。

### 方式 3：獨立瀏覽器試玩 / 油猴腳本

- **獨立互動預覽頁**：直接用瀏覽器開啟 [`demo/index.html`](./demo/index.html) 即可零安裝體驗完整物理特效。
- **網頁 AI 油猴腳本**：在 Tampermonkey / Violentmonkey 安裝 [`userscript/holiday-frost.user.js`](./userscript/holiday-frost.user.js)（或於 Release 頁下載），即可在 ChatGPT、Claude、Gemini Web 啟用。

### 常用指令速查

| 指令 | 用途說明 |
| --- | --- |
| `npm run install:plugin` | 註冊靜默常駐守護程式並立即啟動（推薦 · 零側欄模式） |
| `npm run status` | 查詢設定檔、Daemon PID、自啟動註冊與 CDP 連線狀態 |
| `npm run once` | 單次注入試玩（不註冊常駐，重啟 Antigravity 即恢復） |
| `npm run install:with-sidecar` | （可選）額外啟用左側欄獨立預覽工作台 |
| `npm run uninstall:plugin` | 停止並移除系統自啟動服務，同時即時清除畫面特效與設定分頁 |
| `npm test` | 執行全套 27 項單元測試（物理引擎、安全匯出入、CDP 探測、熱更新） |

---

## 🔒 安全模型與預設檔匯出入

為確保分享與導入社群配色設定檔時不受惡意載荷威脅，[`src/preset-io.mjs`](./src/preset-io.mjs) 與瀏覽器核心 [`src/engine-core.js`](./src/engine-core.js) 實作**雙端一致性白名單校驗（Double-Validation）**：

| 威脅類型 | 防禦機制 |
| --- | --- |
| **原型污染（Prototype Pollution）** | 遞迴掃描並直接拒收任何 `__proto__`、`constructor`、`prototype` 鍵；寫入設定檔前使用 `Object.create(null)` 清洗。 |
| **XSS / HTML 注入** | `antigravity/runtime-bootstrap.js` 全程禁用 `innerHTML`（靜態檢核 **`0` 處**），全介面皆以 `createElement` / `textContent` / `createElementNS` 建構 DOM。 |
| **CSS 注入** | 所有色票欄位嚴格匹配 `/^#[0-9a-fA-F]{6}$/`，拒絕 `expression(...)`、`url(...)`、分號或任何 CSS 字串。 |
| **RCE / 非法指令鍵** | 採用封閉式視覺與物理白名單；自動剝除未知鍵，且明確禁止導入覆寫 `injectSettingsPanel`、`targetScope` 等執行時期控制欄位。 |
| **DoS（大檔 / 深層嵌套 / 控制字元）** | 強制上限 `16 KB`（`16384 bytes`）、拒收 NUL (`\0`) 與控制字元、限制 JSON 巢狀深度 `≤ 4`、鍵總數 `≤ 64`。 |

<details>
<summary>📄 展開檢視純資料 Preset JSON 格式範例（<code>antigravity-holiday-frost/preset/v1</code>）</summary>

```json
{
  "$schema": "antigravity-holiday-frost/preset/v1",
  "format": "antigravity-holiday-frost-preset",
  "version": 1,
  "meta": {
    "name": "Winter Aurora Custom"
  },
  "settings": {
    "theme": "winter-frost",
    "customColorEnabled": true,
    "colorMode": "gradient",
    "gradientType": "linear",
    "gradientAngle": 135,
    "gradientShiftSpeed": 0.45,
    "primaryColor": "#7DD3FC",
    "secondaryColor": "#818CF8",
    "accentColor": "#F472B6",
    "cornerStyle": "frost-ferns",
    "cornerLayout": "diagonal",
    "particleShape": "crystal",
    "ridgeStyle": "snow-ridge",
    "fallSpeed": 1.0,
    "windSway": 1.0,
    "particleScale": 1.0,
    "frostIntensity": 1.0,
    "snowDensity": 1.0,
    "snowpackLevel": 0.35
  }
}
```

</details>

---

## 🧩 架構總覽與目錄結構

```mermaid
flowchart LR
  Config["~/.gemini/antigravity/holiday-frost.json"]
  Daemon["Silent CDP Daemon<br/>(OS fs.watch + Lazy Build)"]
  Renderer["Antigravity Renderer<br/>(Batched Canvas + Native Settings Tab)"]
  GitHub["GitHub main<br/>(git pull --ff-only)"]
  Demo["Web Demo / Userscript<br/>(demo/index.html)"]

  Daemon <-->|"OS fs.watch + Runtime.addBinding 雙向同步"| Config
  Daemon -->|"共用本地 CDP 埠 (零二進位修改 / 不佔側欄)"| Renderer
  Daemon -.->|"設定頁一鍵檢查與套用更新"| GitHub
  Demo -.->|"共用同一 src/engine-core.js 核心引擎"| Renderer
```

```text
antigravity-holiday-frost/
├── assets/                       # README 雙主題向量橫幅與架構展示 SVG
│   ├── banner-dark.svg
│   ├── banner-light.svg
│   ├── showcase-preview.svg
│   └── perf-architecture.svg
├── src/
│   ├── engine-core.js            # 雙層 Canvas 物理引擎（4-Bucket 批次繪製、失焦休眠、雙端預設檔校驗）
│   ├── config.mjs                # 主題色票定義（官方存檔 + 自創主題）與參數正規化
│   ├── config-store.mjs          # 原子化讀寫 ~/.gemini/antigravity/holiday-frost.json
│   └── preset-io.mjs             # Node 端安全 JSON 預設檔導出／導入模組
├── antigravity/
│   ├── cdp-discovery.mjs         # 自動探索 DevToolsActivePort 與 argv.json（共用既有 CDP 埠）
│   ├── cdp-bridge.mjs            # 零依賴 WebSocket CDP 橋接、OS fs.watch 熱重載與雙向 RPC
│   ├── cdp-daemon.mjs            # 背景守護進程（支援更新後自重啟）
│   ├── runtime-bootstrap.js      # 原生設定分頁 UI、即時預覽、分離式 DOM 監聽（0 innerHTML）
│   ├── updater.mjs               # GitHub 安全快進更新器（git pull --ff-only）
│   └── install.mjs               # 跨平台安裝／狀態檢查／完整解除安裝 CLI
├── sidecar/                      # （選用）左側欄預覽工作台
├── demo/index.html               # 瀏覽器獨立互動試玩頁
├── userscript/holiday-frost.user.js  # Tampermonkey / Violentmonkey 網頁腳本
└── test/                         # 27 項 Node 原生測試（node --test）
```

---

## ⚙️ 設定檔參考

所有設定會自動原子寫入 `~/.gemini/antigravity/holiday-frost.json` 並即時同步至所有開啟的 Antigravity 視窗：

| 欄位 | 預設值 | 說明 |
| --- | --- | --- |
| `enabled` | `true` | 總開關（全年有效，無 1/1 到期限制） |
| `theme` | `"winter-frost"` | 目標主題 ID：`winter-frost`（官方 1:1 存檔）或 6 款自創主題 |
| `nativeBehavior` | `"yield"` | `yield`（官方開啟時退讓，到期無縫接手）/ `replace`（強制接管）/ `coexist` |
| `frostEnabled` | `true` | 開啟角落冰晶結霜層 |
| `snowEnabled` | `true` | 開啟頂部飄雪與積雪脊層 |
| `followContextUsage` | `true` | 自動讀取對話 `Ctx %` 連動積雪厚度、雪花量與壓縮雪崩 |
| `typingMelt` | `true` | 打字體溫融霜（0 → 24 字平滑融化至 6%，清空後結霜回歸） |
| `typingPuffs` | `true` | 打字節流輕揚細雪（5 顆） |
| `submitBurst` | `true` | 送出／清空訊息雪爆（22 顆） |

<details>
<summary>🎛️ 展開檢視進階 RGB / 漸層 / 樣式與物理欄位</summary>

| 欄位 | 預設值 | 允許範圍 / 選項 |
| --- | --- | --- |
| `customColorEnabled` | `false` | `true` / `false`（啟用自訂三色與漸層覆蓋） |
| `colorMode` | `"solid"` | `"solid"` / `"gradient"` |
| `gradientType` | `"linear"` | `"linear"` / `"radial"` / `"rainbow"` |
| `gradientAngle` | `135` | `0` – `360`（度） |
| `gradientShiftSpeed` | `0.35` | `0.0` – `2.0`（漸層流動速率倍率） |
| `primaryColor` / `secondaryColor` / `accentColor` | `#7DD3FC` 等 | 嚴格 `#RRGGBB` 十六進位色票 |
| `cornerStyle` | `"frost-ferns"` | `"frost-ferns"` / `"soft-glow"` / `"sparkle-burst"` / `"minimal-rim"` |
| `cornerLayout` | `"diagonal"` | `"diagonal"` / `"top-corners"` / `"all-corners"` |
| `particleShape` | `"auto"` | `"auto"` / `"flake"` / `"crystal"` / `"petal"` / `"sparkle"` / `"heart"` / `"confetti"` / `"ember"` |
| `ridgeStyle` | `"snow-ridge"` | `"snow-ridge"` / `"soft-mist"` / `"none"` |
| `frostIntensity` | `1.0` | `0.2` – `1.8` |
| `snowDensity` | `1.0` | `0.2` – `2.0` |
| `snowpackLevel` | `0.35` | `0.0` – `1.0` |
| `fallSpeed` | `1.0` | `0.3` – `2.5` |
| `windSway` | `1.0` | `0.0` – `2.5` |
| `particleScale` | `1.0` | `0.5` – `2.0` |

</details>

---

## 🛠️ 開發、熱重載與測試

修改 `src/engine-core.js` 或 `antigravity/runtime-bootstrap.js` 後，常駐守護程式會在 ~0.3 秒內透過 OS `fs.watch` 自動無感熱重載至 Antigravity（不關閉目前設定分頁，無須重開 App）。

```bash
# 執行全套 27 項單元與安全性測試
npm test
```

---

## 📄 License

本專案以 [MIT License](./LICENSE) 開源釋出。
