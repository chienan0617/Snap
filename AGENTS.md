# CA Studio — Agent Workspace Rules (`AGENTS.md`)

## 1. Project Identity & Mission

**CA Studio** 為響應式網頁影像與短影音創作平台（React + TypeScript + Vite + Tailwind CSS 毛玻璃設計語言），本次里程碑將既有修圖平台升級為 **「Studio Hub 雙模式入口＋純前端影片剪輯工作台」**，同時整合本地近期專案自動保存與 15 項 WebGL2 調色引擎複用。

深度規格文件（實作前必讀）：
- `@docs/dev-plan/ARCHITECTURE.md`
- `@docs/dev-plan/TASKS.md`
- `@docs/dev-plan/VERIFICATION.md`

## 2. Locked Tech Stack & Versions

| Layer | Technology | Version / Constraint | Notes |
| --- | --- | --- | --- |
| Runtime / Framework | React + Vite | 沿用既有 `package.json` 版本 | 禁止擅自升級主版本或更換 bundler |
| Language | TypeScript | `strict: true` | 禁止 `any`、`@ts-ignore`、`@ts-expect-error` |
| Styling / UI | Tailwind CSS + Lucide React | 沿用既有毛玻璃 Design Tokens | `backdrop-filter: blur()` + 半透明亮邊框 |
| State Management | Zustand | 沿用既有版本 | Hub、Photo、Video 三區狀態嚴格隔離 |
| Video Muxing | `mp4-muxer` | `^5.x`（純 JS、零 WASM） | 本次唯一核准新增之執行期套件；搭配瀏覽器原生 WebCodecs |
| Video Fallback | Browser Native `MediaRecorder` | 原生 Web API | 當 `VideoEncoder` 不可用時自動降級，免裝 FFmpeg.wasm |
| Local Media & Drafts | OPFS + IndexedDB | 原生 Web API（零新依賴） | 大型影片檔優先存 OPFS，元資料存 IndexedDB |
| Testing / Lint | Vitest + ESLint + TypeScript CLI | 沿用既有 repo 設定 | 嚴禁以 `.skip` 跳過失敗測試 |

## 3. Directory Ownership & Import Boundaries

- `src/features/hub/`：Studio Hub 首頁、工作區切換外殼與跨模式近期專案儲存層。
- `src/features/video/`：影片剪輯型別、純時間軸數學引擎、OPFS 媒體儲存、WebCodecs 匯出引擎、播放合成器、Zustand 狀態與 UI 元件。
- `src/features/adjustment/`：既規劃之 15 項 WebGL2 調色引擎；影片工作區僅可透過 `src/features/adjustment/index.ts` 公開介面複用。
- **嚴格單向匯入規則**：
  - `src/features/video/engine/` 必須為純 TypeScript 模組，**禁止**匯入 React、Zustand 或 UI 元件。
  - `src/features/video/components/` 僅透過 `store/` 與 `hooks/` 操作狀態，**禁止**直接呼叫 IndexedDB、OPFS 或 `VideoEncoder`。
  - `src/features/hub/` 僅透過 `index.ts` 掛載修圖與剪片工作區，**禁止**直接存取工作區內部 store 或引擎實作。

## 4. Coding Standards & Naming Conventions

- **檔案命名**：React 元件採 `PascalCase.tsx`；純邏輯、store、hooks 與型別採 `camelCase.ts`；單元測試統一置於各 feature 下的 `__tests__/*.test.ts`。
- **時間與尺寸單位**：所有時間軸欄位一律使用**毫秒整數（`ms`，後綴 `Ms`）**，禁止混用秒與毫秒浮點數；檔案大小一律使用位元組（`Bytes`）。
- **型別與邊界檢查**：所有匯出函式皆須明確宣告參數與回傳型別；外部媒體輸入與 IndexedDB 讀取資料一律經過 runtime validation。
- **錯誤處理模式**：引擎與儲存層統一回傳判別聯集 `Result<T, E>`（`{ ok: true; value: T } | { ok: false; error: E }`），禁止空白 `catch {}` 或靜默吞錯。

## 5. Non-Negotiable Guardrails (Do's and Don'ts)

**NEVER（嚴格禁止）**：
- **NEVER** 引入 `FFmpeg.wasm` 或要求伺服器設定 `COOP / COEP` 標頭，確保可零設定部署於 GitHub Pages／Cloudflare Pages。
- **NEVER** 將 100MB–500MB 的完整影片檔案一次複製多份至 JS 記憶體或以 Base64 塞入 LocalStorage。
- **NEVER** 破壞既有修圖工作室的 AI 去背（Cloudflare + SAM 2.1）、貼圖、文字或右下角 `CA_logo` 品牌浮水印流程。
- **NEVER** 在未釋放 `VideoFrame`（`frame.close()`）、`AudioData`（`data.close()`）與 `URL.createObjectURL`（`revokeObjectURL`）的情況下結束渲染迴圈。
- **NEVER** 修改與當前 Task ID 無關的檔案或擅自新增未核准的 npm 套件。

**ALWAYS（強制遵守）**：
- **ALWAYS** 在動工前盤點既有 CA Studio 專案的實際檔案路徑、路由架構、`CA_logo` 資產路徑與既有濾鏡／調色模組。
- **ALWAYS** 在 WebCodecs 匯出迴圈中使用 `try { ... } finally { frame.close(); }` 確保 GPU/解碼器記憶體零洩漏，並監控 `encoder.encodeQueueSize` 執行背壓（Backpressure）等待。
- **ALWAYS** 在影片專案資料結構中保留 `transitionOut`、`keyframes` 與 `pipTracks` 選填欄位，確保後續多軌與動畫升級無須破壞性遷移。
- **ALWAYS** 在修改任何功能後更新 `docs/dev-plan/TASKS.md` 對應核取方塊（僅限 Done Gate 驗證通過後）。

## 6. Agent Execution & Verification Protocol (Antigravity-Specific)

1. 啟動非瑣碎工作一律先進入 `/plan` 模式，產出 **Phase 0 與 Phase 1** 的 Implementation Plan Artifact 後**停止並等待使用者回覆 `Proceed`**，嚴禁未經審核直接修改程式碼。
2. 嚴格遵循 `docs/dev-plan/TASKS.md` 的 Phase 與依賴順序執行。
3. 僅針對標記 `[PARALLEL-SAFE: Group X]` 且檔案完全不重疊的任務派發平行 Subagent。
4. 每個任務與 Phase 必須實際於 Terminal 執行 `docs/dev-plan/VERIFICATION.md` 對應命令並確認退出碼為 `0` 後，始可標記 `- [x]`。
5. 前端 UI 變更必須透過 Antigravity Browser 工具於 Desktop（`1440x900`）、Tablet（`768x1024`）與 Mobile（`390x844`）視口截圖驗收且 Console 零錯誤。

## 7. Essential Commands Quick Reference

```bash
# 安裝依賴（含核准之 mp4-muxer）
npm install

# 啟動開發伺服器（供 Antigravity Browser 驗證）
npm run dev

# 靜態型別檢查
npx tsc --noEmit

# 程式碼規範檢查
npm run lint

# 執行 Hub 與 Video 模組單元測試
npx vitest run src/features/hub src/features/video

# 正式建置驗證
npm run build
```
