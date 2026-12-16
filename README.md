# Antigravity Holiday Frost

永久保留 Antigravity 原版 **「節慶點綴（Seasonal Touches）」** 結霜與頂部飄雪特效——突破 1 月 1 日到期鎖定，即使未來更新被官方從 App 移除也能無縫接手。

> **與 `antigravity-codex-theme` 同款零側欄干擾架構 · 零二進位修改 · 零外部 npm 依賴（Node.js ≥ 22）**
> 預設**不佔用左側對話列表**，只以靜默背景常駐守護程式（Windows `HKCU\...\Run` + 靜默 `.vbs` / macOS LaunchAgent / Linux systemd user）共用本地 CDP 端口，並在 Antigravity **系統設定側邊欄** 整合貼合 Antigravity 原生視覺風格的 **`節慶點綴 v1.6.0`** 分頁（常駐即時預覽框、官方裝飾存檔雙欄格位、可折疊自創主題、安全設定檔導出／導入與線上熱重載更新）。

---

## 核心特性

- **1:1 忠實保留原版「節慶點綴」雙層特效（`src/engine-core.js`）**
  - **角落冰晶結霜（Frost Layer）**：右上角（100% 規模 `175px`）與左下角（36% 規模）貼合卡片圓角的寒霜徑向霧氣、分桶批次微粒冰晶、深度 2 遞迴分枝霜蕨、1px 圓角冰緣光暈，以及「打字體溫融霜」（0 → 24 字平滑融化至 6%，清空後緩慢結霜回歸）。
  - **頂部飄雪與積雪脊（Snow Layer）**：隨對話上下文 `Ctx %` 動態調整 20–44 顆飄擺雪花與積雪厚度，貼合卡片上圓角弧度的三頻積雪脊、雪花落地高斯微丘堆疊、打字節流揚雪（5 顆）、送出/清空雪爆（22 顆）與上下文壓縮雪崩（28 顆）。
  - **預設共存策略 `yield`**：若官方於節慶期間開啟原版特效則自動退讓不重疊；1 月 1 日過期或未來新版移除時立即無縫接手永久保留。
- **與 `antigravity-codex-theme` 像素級對齊與共存**
  - 設定側邊欄項目與 `Codex 主题`、`用量与分析` 採相同外距（`margin: 0 8px`）、內距（`padding: 4px 8px`）、字級（`14px / 20px`）與等寬版本角標，切換零衝突。
  - 自動偵測 `Codex 主题` 覆寫 `.surface-composer` 為 `padding: 1px` 的情況，消除原生 `data-agy-theme` 的 5px 懸空偏移，讓無論是原版還是插件接管的積雪脊都能 `0px` 貼合輸入框頂部邊緣。
- **安全設定檔導出與導入（`src/preset-io.mjs` · 防注入 / RCE / 原型污染）**
  - 採用純資料格式（`$schema: "antigravity-holiday-frost/preset/v1"`），支援 **導出 JSON**、**導入 JSON** 與 **一鍵複製**。
  - 內建多層防禦：16 KB 容量上限、控制字元與 NUL 位元組拒收、巢狀深度（≤ 4）與鍵數（≤ 64）上限、明文封鎖 `__proto__ / constructor / prototype` 原型污染、封閉式視覺白名單（忽略任何未知鍵並禁止覆寫 `injectSettingsPanel`）、嚴格 `#RRGGBB` 色彩正則防 CSS 注入、全前端 `textContent` 防 XSS，加上背景端二次正規化清洗。
- **極簡輕量效能架構（`v1.6.0`）**
  - **渲染與 GC 零浪費**：預設靜止態視覺結構快取（0 次/幀 `normalizeConfig` 與臨時物件配置）、`FrostCrystalRenderer` 實例級分桶陣列重用與 8-slot 精簡 LRU 快取、`SnowRidgeSimulation` 4-Bucket 透明度合併繪製（44 顆圓晶雪花僅需 ≤ 4 次 `fill()` 繪製呼叫，draw calls 降低 6–10×）。
  - **焦點與閒置省電**：平靜飄雪節奏自動節流至 `68ms`（約 14.5fps），打字揚雪／雪爆瞬間升頻至 60fps；視窗失焦（`blur`）或隱藏時立即休眠渲染與輪詢迴圈，保留靜態積雪脊並將背景 CPU/GPU 佔用降至接近 `0%`。
  - **OS 事件驅動零空轉背景守護**：以原生 `fs.watch` 取代每秒 `fs.statSync` 磁碟輪詢（閒置 0 次/秒 syscall），採 Lazy Bundle Build（目標皆已連線時 0 磁碟讀取與字串組裝）及自適應探測頻率（已連線 15s／斷線指數退避）。
  - **頂層分離式 DOM 監聽**：關閉全頁 `subtree` 屬性監聽，將主題屬性監聽限定於 `<html>`/`<body>` 兩節點；`childList` 過濾純文字串流（AI 串流輸出時零掃描開銷），並快取雪脊位移避免重複 `getComputedStyle` Reflow。
- **熱重載與一鍵線上更新（`antigravity/updater.mjs`）**
  - 背景守護程式透過 OS `fs.watch` 即時監聽 `src/engine-core.js`、`antigravity/runtime-bootstrap.js` 與 `holiday-frost.json`，檔案異動時 0.3 秒內自動無感熱重載（不關閉目前開啟的設定分頁，無需重啟 Antigravity）。
  - 設定分頁內建 **「立即熱重載」**、**「檢查更新」** 與 **「更新並熱重載」**（透過 `git pull --ff-only origin main` 安全拉取更新並自動熱重載／必要時自重啟守護程式）。
- **官方裝飾存檔 + 可展開自創主題收納區（點擊目標就地展開二級菜單）**
  - **上方「官方裝飾存檔」**：專門收錄官方推出過的節日裝飾（目前為 `winter-frost` 2026 冬日結霜 1:1，未來官方推出新節日可持續存檔），點擊該目標即可在正下方原地展開二級自訂義菜單。
  - **下方「自創主題」（預設折疊收納，可展開）**：收納擴充自創主題（春節紅金、春櫻落英、玫瑰星語、極光霜雪、萬聖幽霧、暖冬星芒），點擊任一主題即套用並在項目正下方展開同一套二級自訂義菜單。
  - **二級自訂義菜單支援**：
    - **RGB / 漸層**：自選三色 RGB、單色與多色漸層（`linear` 線性 / `radial` 放射 / `rainbow` 流光彩虹）、漸層角度（`0°–360°`）與流動速度（`0.0x–2.0x`）。
    - **樣式 / 速度**：4 種角落樣式、3 種角落佈局、7 種粒子形狀、3 種堆積樣式，以及飄落速度、風力搖擺、粒子大小、濃郁度、密度與堆積厚度。
    - **互動 / 共存**：角落與飄落層開關、跟隨 `Ctx %`、原生共存策略（`yield` / `replace` / `coexist`）、打字融霜、揚雪、雪爆與懸停關閉鈕。

---

## 架構總覽

```mermaid
flowchart LR
  Config["~/.gemini/antigravity/holiday-frost.json"]
  Service["Silent OS Background Service<br/>(HKCU Run / LaunchAgent / systemd)"]
  Renderer["Antigravity Renderer<br/>(Composer Frost + Snow + Settings Tab)"]
  Demo["Standalone Demo / Userscript<br/>(demo/index.html)"]

  Service <-->|"熱監聽 + Runtime.addBinding 雙向回寫"| Config
  Service -->|"共用本地 CDP 端口 (零二進位修改 / 不佔左側欄)"| Renderer
  Demo -.->|"共用同一核心引擎"| Renderer
```

---

## 快速開始

### 1. 一鍵安裝至 Antigravity（推薦 · 與 Codex 主題同款無側欄模式）

系統需求：**Node.js ≥ 22.13.0**（使用內建 `WebSocket`，無須 `npm install`）。

```bash
git clone https://github.com/Superboy234/antigravity-holiday-frost.git
cd antigravity-holiday-frost

# 註冊並立即啟動靜默背景服務（Windows HKCU Run / macOS LaunchAgent / Linux systemd）
npm run install:plugin

# 檢查執行狀態、CDP 端點與自啟動註冊
npm run status
```

安裝完成後，打開 Antigravity **系統設定** 即可在左側選單底部看見 **`節慶點綴 v1.6.0`** 分頁；完全不會在主介面左側對話欄新增多餘按鈕。

> **共用 CDP 端口說明**：若您已安裝 `antigravity-codex-theme` 或已在 `~/.antigravity/argv.json` 啟用 `"remote-debugging-port"`，本插件會自動讀取 `DevToolsActivePort` 並共用同一個本地 CDP 端口，無需重新啟動 Antigravity。

#### 其他模式

```bash
# 單次注入試玩（不註冊常駐，重開即恢復）
npm run once

# （可選）若另外希望在左側欄額外顯示獨立預覽工作台
npm run install:with-sidecar

# 完整解除安裝（停止並移除系統服務、即時清除畫面特效與設定分頁）
npm run uninstall:plugin
```

### 2. 瀏覽器獨立試玩 / 油猴腳本

- 雙擊開啟 [`demo/index.html`](./demo/index.html) 即可在任意瀏覽器體驗完整物理互動。
- 在 Tampermonkey / Violentmonkey 安裝 [`userscript/holiday-frost.user.js`](./userscript/holiday-frost.user.js) 可用於 ChatGPT、Claude、Gemini Web。

---

## 設定檔（`~/.gemini/antigravity/holiday-frost.json`）

| 欄位 | 預設值 | 說明 |
| --- | --- | --- |
| `enabled` | `true` | 總開關（全年無 1/1 日期限制） |
| `theme` | `"winter-frost"` | `winter-frost`（原版 1:1）/ `aurora-ice` / `sakura-drift` / `solstice-gold` |
| `nativeBehavior` | `"yield"` | `yield`（官方開啟時退讓，1/1 後接手）/ `replace`（一律由插件接管）/ `coexist` |
| `frostEnabled` | `true` | 角落冰晶結霜層 |
| `snowEnabled` | `true` | 頂部飄雪與積雪脊層 |
| `followContextUsage` | `true` | 自動讀取 `Ctx %` 連動積雪厚度、雪花量與壓縮雪崩 |
| `frostIntensity` | `1.0` | 冰霜濃郁度（`0.2` – `1.8`） |
| `snowDensity` | `1.0` | 飄雪密度（`0.2` – `2.0`） |
| `snowpackLevel` | `0.35` | 基準積雪厚度（`0` – `1`） |
| `typingMelt` | `true` | 打字體溫融霜（0 → 24 字） |
| `typingPuffs` | `true` | 打字輕揚細雪 |
| `submitBurst` | `true` | 送出／清空訊息雪爆 |

---

## 測試

```bash
npm test
```

## License

[MIT](./LICENSE)
