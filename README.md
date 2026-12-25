<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/hero-dark.webp">
  <img src="docs/media/hero-light.webp" width="100%" alt="Antigravity Holiday Frost：積著雪、角落結霜的空白訊息輸入框，提示文字的位置寫著「過了 1 月 1 日，霜還在。」，後面掛著一本撕頁日曆（深色版是 1 月 1 日，淺色版是大暑）">
</picture>

<br />

<h3>永久留存 Antigravity 原版「節慶點綴（Seasonal Touches）」結霜、飄雪與聖誕帽彩蛋</h3>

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
  <img src="https://img.shields.io/badge/Unfocused-0%20frames-A78BFA?style=for-the-badge&labelColor=0F172A" alt="No animation frames while unfocused">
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
- **全管線極簡輕量**：雪花分桶批次繪製、霜層只在畫面真的會變時重繪、視窗失焦零動畫幀、設定與原始碼以 OS `fs.watch` 監聽而非輪詢。

<div align="center">
  <a href="docs/media/promo.mp4"><img src="docs/media/promo-preview.webp" width="100%" alt="動態預覽：日曆從 12 月 31 日撕到 1 月 1 日，雪停了一下又繼續下，再一路撕到大暑，輸入框上的霜和積雪都還在。點開的完整影片接著示範打字融霜（滿二十四個字（含標點）只剩 6%）與送出後霜結回來。"></a>
  <p>點圖看完整影片（27 秒，有聲）。</p>
</div>

<sub>霜的位置、落雪與融霜速度由專案的 <code>src/engine-core.js</code> 計算，輸入框照 <code>demo/index.html</code> 重製（原本的提示文字在影片中省略，在主圖中換成標語）。為了近看，主圖與影片都放大了畫面、調濃了霜並補上更細的針葉，積雪、雪量、雪花大小、飄雪範圍與送出時的雪爆也加大；近景大雪花與雪爆為另外繪製，淺色主圖的雪改用白色。1 月 1 日雪停的那一下是剪接效果。Ctx 為示範數值。</sub>

---

## 🎨 介面與互動預覽

<div align="center">
  <img src="./assets/showcase-preview.svg" alt="Antigravity Holiday Frost Native Settings UI & Level-2 Drawer Preview" width="100%">
</div>

<br />

| 設計區塊 | 體驗細節 |
| --- | --- |
| **常駐 1:1 即時預覽框** | 內嵌於設定頁頂端且調整參數時不閃爍重繪；可直接在預覽輸入框打字實測體溫融霜、按 `Enter` 體驗雪爆、點擊「雪崩」按鈕，並獨立切換「跟隨介面 / 深色 / 淺色」背景檢視對比度。 |
| **上方：官方裝飾存檔** | 採雙欄格位收納官方推出過的節日裝飾：已收錄 **`2026 冬日結霜（1:1 原版）`** 與 **`2026 聖誕帽彩蛋（1:1 原版）`**，並於下方持續**預留未來官方節日擴充槽位**；點擊卡片直接在正下方原地展開二級自訂抽屜。 |
| **下方：自創主題收納區** | 預設折疊不干擾主視覺，展開後提供 6 款擴充主題（春節紅金、春櫻落英、玫瑰星語、極光霜雪、萬聖幽霧、暖冬星芒），點擊同樣套用並就地展開二級自訂抽屜。 |
| **原地展開二級自訂抽屜** | 分三大分頁：**RGB 與漸層**（三色自選、單色／線性／放射／流光彩虹、角度 `0°–360°`、流動速度）、**樣式與速度**（4 種角落樣式、3 種佈局、7 種粒子形狀、3 種堆積樣式、全套物理滑桿）、**互動與共存**。 |
| **原生雙色與 Codex 對齊** | 完整 Light / Dark 雙套色票（含預覽工具列與右鍵快捷選單獨立隔離變數）；自動偵測 `Codex 主题` 的 `.surface-composer` `padding: 1px`，消除原生 `5px` 懸空偏移達成 `0px` 貼合。 |

---

## ✨ 核心能力矩陣

| 能力維度 | 原版 Antigravity Seasonal Touches | Antigravity Holiday Frost (`v1.8.1`) |
| --- | --- | --- |
| **有效期限制** | 僅限節慶期間（1/1 到期移除；聖誕帽點完即隱藏） | **永久留存**，全年可用且可於官方過期／點完隱藏後無縫接手 |
| **角落冰晶結霜層** | 右上 100% + 左下 36% 霜霧／微粒／深度 2 霜蕨／冰緣 | **1:1 完整保留**，另增 4 種角落樣式與 3 種角落佈局 |
| **頂部飄雪與積雪脊** | 隨 `Ctx %` 動態調整雪量、三頻積雪脊、高斯微丘 | **1:1 完整保留**，另增 7 種粒子形狀與 3 種堆積樣式 |
| **聖誕帽彩蛋層（12/25 新增）** | 輸入框左上角深紅聖誕帽、懸停搖擺、點擊跳躍與 8 顆 Emoji 煙火（慶祝一次即消失） | **Clean-Room 向量毛絨聖誕帽永久保留**：可無限次點擊彈跳放煙火、支援左上／右上鏡像、縮放、經典紅／主題漸層染色，並與官方原生獨立退讓 |
| **打字體溫融霜與物理互動** | 0 → 24 字平滑融霜、揚雪 5 顆、送出雪爆 22 顆、壓縮雪崩 28 顆 | **1:1 完整保留**，融霜、揚雪、送出雪爆在設定頁各有開關 |
| **配色與漸層自訂** | 固定冬日冰藍 | **自由三色 RGB + 線性／放射／流光彩虹漸層**（可調角度與流速） |
| **設定檔分享與備份** | 無 | **硬化純資料 JSON 導出／導入／複製**（防原型污染與注入） |
| **線上維護與熱更新** | 隨 App 整體發版 | **0.3 秒 OS 事件熱重載** + 設定頁內建「檢查更新／一鍵更新」 |
| **跨平台試玩與延伸** | 僅限 Antigravity App | 附獨立瀏覽器 [`demo/index.html`](./demo/index.html) 與油猴腳本 [`holiday-frost.user.js`](./userscript/holiday-frost.user.js) |

---

## ⚡ 極簡輕量效能架構

<div align="center">
  <img src="./assets/perf-architecture.svg" alt="v1.7.0 效能指標" width="100%">
</div>

<br />

`v1.7.0` 對照 `v1.6.0`。以下是用假時鐘與計數用 Canvas 在 Node 內跑出的**呼叫次數**（預設主題、600×110 輸入框），可以重現，和機器快慢無關：

| 情境 | `v1.6.0` | `v1.7.0` |
| --- | --- | --- |
| **結霜長滿一次**，60 Hz 螢幕 | 重繪 316 次 | **163 次** |
| **結霜長滿一次**，144 Hz 螢幕 | 重繪 759 次 | **191 次** |
| **結霜長滿一次**，240 Hz 螢幕 | 重繪 1,264 次 | **207 次** |
| **輸入 20 個字**時讀取輸入框內容（會觸發版面計算） | 60 次 | **20 次**，同一幀內的多次輸入只讀一次 |
| **視窗失焦時內容改變** | 100 個動畫幀 | **0 個動畫幀**，只補畫一次 |
| **拖動積雪滑桿 10 格** | 霜層重繪 10 次 | **0 次** |
| **連續改 10 次設定** | 主機存檔 10 次、樣式表重寫 10 次 | **存檔最多每 200 ms 一次**、樣式表 0 次 |

延續自先前版本的設計：

- **雪花分桶批次繪製**：官方主題的圓形雪花依透明度分 16 階合併填色，平均 22 顆雪花約 11 次 `fill()`；花瓣、愛心等有旋轉的形狀仍逐顆繪製。
- **低頻環境飄雪**：約 70 ms 一拍（60 Hz 螢幕上為 12 fps，與官方相同），揚雪與雪爆期間才升到螢幕更新率。
- **失焦、隱藏、捲出畫面即休眠**：動畫迴圈完全停止，畫面保留靜態積雪。
- **背景守護程式**：設定檔與原始碼用 OS `fs.watch` 監聽；已連線時每 15 秒確認一次目標視窗，未連線時每 3–12 秒尋找一次。
- **DOM 監聽**：純文字變動直接忽略；有元素增減時才重新尋找輸入框，並合併為最多每 350 ms 一次。

---

## 🚀 快速安裝

> **系統需求**：**Node.js ≥ 22.13.0**（原生內建 `WebSocket` 與 `fs.watch`，完全不需要 `npm install`）。

### 事前準備：讓 Antigravity 開啟本機除錯埠

本外掛透過 Chromium DevTools 協定（CDP）把特效畫進視窗，所以 Antigravity 啟動時必須帶上 `--remote-debugging-port`。`0` 代表由系統挑一個空的埠，守護程式會從 Antigravity 寫出的 `DevToolsActivePort` 檔案得知是哪一個：

| 系統 | 作法 |
| --- | --- |
| **Windows** | 在 Antigravity 捷徑按右鍵 →「內容」→「目標」，在最後面加上 ` --remote-debugging-port=0`（前面留一個空格），之後都從這個捷徑開啟 |
| **macOS** | `open -a Antigravity --args --remote-debugging-port=0` |
| **Linux** | `antigravity --remote-debugging-port=0` |

Antigravity 2.43.0 不會讀取 `argv.json` 裡的 `remote-debugging-port`，只在那裡設定是沒有作用的。

> **請先了解風險**：除錯埠只開在本機，但開著的時候，這台電腦上的任何程式都能透過它控制 Antigravity 視窗。這也不是官方支援的擴充方式，日後的 App 更新可能讓它失效。不能接受的話請不要安裝，改用下面的瀏覽器試玩頁。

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

前往 [**Latest Release**](https://github.com/Superboy234/antigravity-holiday-frost/releases/latest) 下載 `antigravity-holiday-frost-vX.Y.Z.zip`（附 `SHA256SUMS.txt` 校驗檔），解壓後於目錄執行：

```bash
npm run install:plugin
```

> **與 `antigravity-codex-theme` 並用**：兩者共用同一個除錯埠，已經為它設定過啟動參數就不必再設一次。設定分頁與輸入框雪脊會配合它的版面對齊。

### 從 `v1.6.0` 更新

- 裝過左側欄工作台的人請重新執行 `npm run install:with-sidecar`：先前版本少複製一個檔案，工作台無法啟動。
- Windows 使用者名稱或安裝路徑含中文等非 ASCII 字元、搬過資料夾或換過 Node 的人，請重新執行 `npm run install:plugin`。
- 原本靠 `9222`／`9223` 自動連上的人，請改用上面的啟動參數，或參考[安全模型](#-安全模型與預設檔匯出入)開啟該選項。

### 方式 3：獨立瀏覽器試玩 / 油猴腳本

- **獨立互動預覽頁**：直接用瀏覽器開啟 [`demo/index.html`](./demo/index.html) 即可零安裝體驗完整物理特效。
- **網頁 AI 油猴腳本**：在 Tampermonkey / Violentmonkey 安裝 [`userscript/holiday-frost.user.js`](./userscript/holiday-frost.user.js)（或於 Release 頁下載），即可在 ChatGPT、Claude、Gemini Web 啟用。找到聊天輸入框後才會出現雪花按鈕：點一下換主題，Shift + 點一下開關特效。

### 常用指令速查

| 指令 | 用途說明 |
| --- | --- |
| `npm run install:plugin` | 註冊靜默常駐守護程式並立即啟動（推薦 · 零側欄模式） |
| `npm run status` | 查詢設定檔、Daemon PID、自啟動註冊、CDP 連線，以及守護程式最後回報的狀態與錯誤 |
| `npm run once` | 單次注入試玩（不註冊常駐，重啟 Antigravity 即恢復） |
| `npm run install:with-sidecar` | （可選）額外啟用左側欄獨立預覽工作台 |
| `npm run studio` | （可選）在瀏覽器開啟預覽工作台 `http://127.0.0.1:8791`；換埠用 `npm run studio -- --port 9000` |
| `npm run uninstall:plugin` | 停止並移除系統自啟動服務，同時即時清除畫面特效與設定分頁 |
| `npm test` | 執行全套自動化測試（物理引擎、注入端生命週期、安全匯出入、CDP 橋接、更新器、安裝器） |

---

## 🔒 安全模型與預設檔匯出入

導入別人分享的預設檔時，[`src/preset-io.mjs`](./src/preset-io.mjs) 與瀏覽器核心 [`src/engine-core.js`](./src/engine-core.js) 使用**同一套白名單校驗**（由測試確認兩端結果一致）：

| 威脅類型 | 防禦機制 |
| --- | --- |
| **原型污染（Prototype Pollution）** | 遞迴掃描並直接拒收任何 `__proto__`、`constructor`、`prototype` 鍵；寫入設定檔前使用 `Object.create(null)` 清洗。 |
| **XSS / HTML 注入** | `antigravity/runtime-bootstrap.js` 全程禁用 `innerHTML`（靜態檢核 **`0` 處**），全介面皆以 `createElement` / `textContent` / `createElementNS` 建構 DOM。 |
| **CSS 注入** | 所有色票欄位嚴格匹配 `/^#[0-9a-fA-F]{6}$/`，拒絕 `expression(...)`、`url(...)`、分號或任何 CSS 字串。 |
| **RCE / 非法指令鍵** | 採用封閉式視覺與物理白名單；自動剝除未知鍵，且明確禁止導入覆寫 `injectSettingsPanel`、`targetScope`、`respectReducedMotion`、`surfaceMode` 這些個人偏好與控制欄位。 |
| **DoS（大檔 / 深層嵌套 / 控制字元）** | 強制上限 `16 KB`（`16384 bytes`）、拒收 NUL (`\0`) 與控制字元、限制 JSON 巢狀深度 `≤ 4`、鍵總數 `≤ 64`。 |

### 守護程式會連到哪裡

- **只連 Antigravity 的埠**：埠號來自 Antigravity 自己寫出的檔案，或你用 `--port`／`AG_HOLIDAY_FROST_CDP_PORT` 指定的值。常見的 `9222`／`9223` 預設不會去試，因為那也可能是你另外開來除錯的 Chrome；要啟用請加 `--allow-default-port` 或設定 `AG_HOLIDAY_FROST_ALLOW_DEFAULT_PORT=1`，用這種方式連上時設定頁的一鍵更新會停用。
- **只認 Antigravity 的介面**：網址必須是 `vscode-file:`，或主機名稱剛好是 `127.0.0.1`、`localhost`、`[::1]`；接著還要在頁面內確認是 Antigravity 的介面，才會注入並開放存檔與更新。App 內建瀏覽器裡的其他本機網頁不會拿到這些功能，視窗離開 App 介面時也會立即收回。
- **限制**：這項檢查用來分辨 App 與其他頁面，擋不住刻意偽裝成 App 的本機惡意網頁。

<details>
<summary>📄 展開檢視純資料 Preset JSON 格式範例（<code>antigravity-holiday-frost/preset/v1</code>）</summary>

```json
{
  "$schema": "antigravity-holiday-frost/preset/v1",
  "formatVersion": 1,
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
  GitHub["GitHub main<br/>(git fetch + merge --ff-only)"]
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
│   ├── engine-core.js            # 雙層 Canvas 物理引擎（分桶批次繪製、按需重繪、失焦休眠、預設檔校驗）
│   ├── config.mjs                # 主題色票定義（官方存檔 + 自創主題）與參數正規化
│   ├── config-store.mjs          # 原子化讀寫 ~/.gemini/antigravity/holiday-frost.json
│   └── preset-io.mjs             # Node 端安全 JSON 預設檔導出／導入模組
├── antigravity/
│   ├── cdp-discovery.mjs         # 從 DevToolsActivePort 與 argv.json 找出 Antigravity 的 CDP 埠並確認身分
│   ├── cdp-bridge.mjs            # 零依賴 WebSocket CDP 橋接、OS fs.watch 熱重載與雙向 RPC
│   ├── cdp-daemon.mjs            # 背景守護進程（支援更新後自重啟）
│   ├── daemon-status.mjs         # 守護程式狀態檔 holiday-frost-status.json
│   ├── runtime-bootstrap.js      # 原生設定分頁 UI、即時預覽、分離式 DOM 監聽（0 innerHTML）
│   ├── updater.mjs               # GitHub 快進更新器（只快進，中途失敗會還原）
│   └── install.mjs               # 跨平台安裝／狀態檢查／完整解除安裝 CLI
├── sidecar/                      # （選用）左側欄預覽工作台
├── demo/index.html               # 瀏覽器獨立互動試玩頁
├── userscript/holiday-frost.user.js  # Tampermonkey / Violentmonkey 網頁腳本
├── test-support/                 # 測試用假 DOM 與虛擬時鐘
└── test/                         # Node 原生測試（node --test）
```

---

## 🔧 設定檔參考

所有設定會自動原子寫入 `~/.gemini/antigravity/holiday-frost.json` 並即時同步至所有開啟的 Antigravity 視窗。檔案若因手動編輯而損壞，下次存檔前會先備份成 `holiday-frost.json.corrupt-<時間>.bak`，不會自動刪除：

| 欄位 | 預設值 | 說明 |
| --- | --- | --- |
| `enabled` | `true` | 總開關（全年有效，無 1/1 到期限制） |
| `theme` | `"winter-frost"` | 目標主題 ID：`winter-frost`、`santa-hat`（官方 1:1 存檔）或 6 款自創主題 |
| `nativeBehavior` | `"yield"` | `yield`（官方開啟時分層退讓，過期或點完無縫接手）/ `replace`（強制接管）/ `coexist` |
| `frostEnabled` | `true` | 開啟角落冰晶結霜層 |
| `snowEnabled` | `true` | 開啟頂部飄雪與積雪脊層 |
| `hatEnabled` | `true` | 開啟輸入框角上立體向量聖誕帽彩蛋層（零常駐動畫幀、支援獨立退讓） |
| `hatCardEnabled` | `true` | 點擊聖誕帽平滑展開上方驚喜彩蛋卡片（可自由開關；關閉後僅原地彈跳放煙火） |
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
| `frostIntensity` | `1.0` | `0.1` – `1.8` |
| `snowDensity` | `1.0` | `0.2` – `2.0` |
| `snowpackLevel` | `0.35` | `0.0` – `1.0` |
| `fallSpeed` | `1.0` | `0.2` – `2.5` |
| `windSway` | `1.0` | `0.0` – `2.5` |
| `particleScale` | `1.0` | `0.5` – `2.0` |
| `hatPosition` | `"left"` | `"left"`（原版左上角）/ `"right"`（右上角鏡像） |
| `hatColorMode` | `"classic"` | `"classic"`（經典深紅毛呢）/ `"theme"`（跟隨主題或自訂漸層） |
| `hatScale` | `1.0` | `0.6` – `1.5` |
| `hatPartyBurst` | `true` | `true` / `false`（點擊聖誕帽噴發 8 顆 Emoji 派對煙火） |

</details>

---

## 🛠️ 開發、熱重載與測試

修改 `src/engine-core.js` 或 `antigravity/runtime-bootstrap.js` 後，常駐守護程式會在 ~0.3 秒內透過 OS `fs.watch` 自動無感熱重載至 Antigravity（不關閉目前設定分頁，無須重開 App）。

```bash
# 執行全套測試（零依賴，不需要 npm install）
npm test
```

---

## 📄 License

本專案以 [MIT License](./LICENSE) 開源釋出。
