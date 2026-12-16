# Antigravity Holiday Frost

將節慶結霜與互動飄雪特效抽離成獨立、零依賴、全年可用的插件系統，提供 **Antigravity 主視窗即時注入（CDP Daemon）**、**Antigravity 官方 Sidecar 控制工作台（Holiday Frost Studio）**，以及 **瀏覽器互動 Demo / 通用油猴腳本**。

> **100% Clean-Room 原創實作 · 零二進位修改 · 零外部 npm 依賴（Node.js ≥ 22）**
> 本專案完全以獨立編寫的雙層 Canvas 渲染與物理引擎實作，不修改任何 Antigravity 執行檔或 `app.asar`，並針對與其他插件（例如 `antigravity-codex-theme` 與 `cli-conversation-sync`）和平共存進行設計。

---

## 功能亮點

- **雙層獨立 Canvas 引擎（`src/engine-core.js`）**
  - **Layer 1 · 角落冰晶結霜（Frost Layer）**：貼合輸入框圓角的寒霜徑向霧氣、分桶批次渲染微粒冰晶、遞迴分枝霜蕨（Ice Ferns）與 1px 冰緣微光；支援「打字體溫融霜」（輸入 0 → 24 字平滑融化，清空後慢慢凝結）。
  - **Layer 2 · 頂部飄雪與積雪脊（Snow Layer）**：隨風搖擺的飄落粒子、貼合卡片上圓角弧度的三頻平滑積雪脊、粒子落地高斯微丘堆疊、打字輕盈揚雪、送出訊息雪爆震落、以及上下文濃度連動（自動偵測 `Ctx %` 或手動滑桿調整）。
- **四套季節主題（深 / 淺色自動適配）**
  - `winter-frost` **冬日冰霜**（經典圓晶雪花 + 冰藍霜蕨）
  - `aurora-ice` **極光霜雪**（翡翠極光霧氣 + 四芒星晶）
  - `sakura-drift` **春櫻落英**（櫻粉光暈 + 旋轉飄落花瓣）
  - `solstice-gold` **暖冬星芒**（香檳暖金微霜 + 星芒粒子）
- **效能與無障礙防護**
  - 內建 `IntersectionObserver` 離屏自動休眠、`visibilitychange` 頁面隱藏暫停、DPR 變化重繪、與 `prefers-reduced-motion` 靜態降級模式。
- **與既有插件零衝突共存**
  - 獨立 DOM 命名空間（`data-ag-hf-*` / `ag-hf-*`）與獨立 CDP WebSocket session，直接共用既有 `DevToolsActivePort`，不干擾 `antigravity-codex-theme` 或官方 Sidecar 插件。
  - 內建設定頁整合：在 Antigravity 系統設定側邊欄新增 **Seasonal Frost** 原生風格控制分頁，並可透過右鍵點擊積雪脊開啟快捷切換選單。

---

## 架構總覽

```mermaid
flowchart LR
  Config["~/.gemini/antigravity/holiday-frost.json"]
  Studio["Official Sidecar Web-UI<br/>(Holiday Frost Studio)"]
  Daemon["Zero-Dep CDP Daemon<br/>(antigravity/cdp-daemon.mjs)"]
  Renderer["Antigravity Renderer<br/>(runtime-bootstrap.js + engine-core.js)"]
  Demo["Standalone Demo / Userscript<br/>(demo/index.html)"]

  Studio <-->|"讀寫與 CSRF 保護 API"| Config
  Daemon <-->|"檔案熱監聽 + Runtime.addBinding 回寫"| Config
  Daemon -->|"本地 CDP WebSocket (無檔案修補)"| Renderer
  Demo -.->|"共用同一核心引擎"| Renderer
```

---

## 快速開始

### 方式一：直接試玩（不需安裝）

用任意瀏覽器直接開啟 [`demo/index.html`](./demo/index.html)，即可即時體驗冰霜結霧、打字融霜、飄雪堆積、送出雪爆與四套季節主題。

### 方式二：安裝至 Antigravity App（推薦）

系統需求：**Node.js ≥ 22.13.0**（使用內建 `WebSocket`，無須執行 `npm install`）。

```bash
git clone https://github.com/Superboy234/antigravity-holiday-frost.git
cd antigravity-holiday-frost

# 檢查本機 Antigravity CDP 端點與狀態
npm run status

# 一鍵安裝官方 Sidecar Studio（左側欄面板）+ 啟動主視窗 CDP 注入守護程式
npm run install:all

# （可選）加上開機自動啟動
node antigravity/install.mjs install --all --autostart
```

也可以單獨選擇其中一種模式：

```bash
# 只安裝官方 Sidecar 控制與預覽面板（~/.gemini/config/plugins/antigravity-holiday-frost）
npm run install:sidecar

# 只啟動主視窗即時注入（或單次注入測試）
npm run install:cdp
npm run once
```

> **提示**：主視窗即時注入需要 Antigravity 開啟本地 CDP 端口（若您已安裝 `antigravity-codex-theme` 或已在 `~/.antigravity/argv.json` 設定 `"remote-debugging-port": 9222`，本工具會自動偵測並直接共用同一個端口，無需重新啟動 App）。

#### 完整卸載

```bash
npm run uninstall:all
```

卸載會停止本插件的 CDP 守護程式、即時清除主視窗內注入的 DOM 節點、移除自動啟動項目，並刪除 Sidecar 插件目錄，不影響 Antigravity 原生檔案與其他插件。

### 方式三：瀏覽器油猴腳本（Userscript）

在 Tampermonkey / Violentmonkey 安裝 [`userscript/holiday-frost.user.js`](./userscript/holiday-frost.user.js)，即可在 ChatGPT、Claude、Gemini Web 與本地 Web 對話框上使用相同特效（點擊右下角 `❄` 切換主題，`Shift + 點擊` 開關特效）。

---

## 設定檔與熱同步

所有設定預設儲存於 `~/.gemini/antigravity/holiday-frost.json`（可透過環境變數 `AG_HOLIDAY_FROST_CONFIG` 覆寫）。
無論在 **Antigravity 系統設定 → Seasonal Frost** 或 **左側欄 Holiday Frost Studio** 修改參數，兩邊都會透過同一份設定檔即時熱同步。

| 欄位 | 預設值 | 說明 |
| --- | --- | --- |
| `enabled` | `true` | 總開關（全年無日期限制） |
| `theme` | `"winter-frost"` | `winter-frost` / `aurora-ice` / `sakura-drift` / `solstice-gold` |
| `surfaceMode` | `"auto"` | `auto`（自動量測卡片背景亮度）/ `dark` / `light` |
| `frostEnabled` | `true` | 角落冰晶結霜層開關 |
| `snowEnabled` | `true` | 頂部飄雪與積雪脊層開關 |
| `frostIntensity` | `1.0` | 冰霜濃郁度（`0.1` – `1.8`） |
| `snowDensity` | `1.0` | 飄雪密度倍率（`0.2` – `2.0`） |
| `snowpackLevel` | `0.35` | 預設積雪厚度（`0` – `1`） |
| `followContextUsage` | `true` | 自動跟隨輸入框附近 `Ctx %` 調整積雪厚度與雪量 |
| `typingMelt` | `true` | 打字體溫融霜動畫 |
| `meltCharCount` | `24` | 達到最大融化程度的輸入字數 |
| `typingPuffs` | `true` | 打字揚雪粒子 |
| `submitBurst` | `true` | 送出/清空訊息雪爆與積雪震落 |
| `nativeBehavior` | `"replace"` | 偵測到官方原生節日特效時的行為：`replace` / `yield` / `coexist` |
| `targetScope` | `"all"` | `all`（主輸入框 + 側邊分叉輸入框）或 `primary`（僅主輸入框） |

---

## 執行自動化測試

```bash
npm test
```

測試涵蓋設定正規化、雙層 Canvas 渲染與物理模擬（無頭 mock Canvas2D）、JSONC / `DevToolsActivePort` 探測、以及 Sidecar HTTP 伺服器與 CSRF Token 防護驗證。

---

## License

[MIT](./LICENSE)
