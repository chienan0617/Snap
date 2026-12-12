# CA Studio — Tri-Mode Agent Workspace Rules (`AGENTS.md`)

## 1. Project Identity & Mission

**CA Studio** 為響應式網頁「圖／影／音」三模式創作平台（React + TypeScript + Vite + Tailwind CSS 毛玻璃設計語言），整合 **Studio Hub 入口首頁**、**修圖工作室**、**影片剪輯工作台** 與 **音樂剪輯工作台（Audio Studio）**。

深度規格文件（實作前必讀）：
- Audio Studio（目前里程碑）：
  - `@docs/dev-plan/audio-studio/ARCHITECTURE.md`
  - `@docs/dev-plan/audio-studio/TASKS.md`
  - `@docs/dev-plan/audio-studio/VERIFICATION.md`
- Video Studio & Hub（既有紀錄）：
  - `@docs/dev-plan/ARCHITECTURE.md`
  - `@docs/dev-plan/TASKS.md`
  - `@docs/dev-plan/VERIFICATION.md`

## 2. Locked Tech Stack & Versions

| Layer | Technology | Version / Constraint | Notes |
| --- | --- | --- | --- |
| Runtime / Framework | React + Vite | 沿用既有 `package.json` 版本 | 禁止升級主版本或更換 bundler |
| Language | TypeScript | `strict: true` | 禁止 `any`、`@ts-ignore`、`@ts-expect-error` |
| Styling / UI | Tailwind CSS + Lucide React | 沿用既有毛玻璃 Design Tokens | `backdrop-filter: blur()` + 半透明亮邊框 |
| State Management | Zustand | 沿用既有版本 | Hub、Photo、Video、Audio 四區狀態嚴格隔離 |
| Video Muxing | `mp4-muxer` | `^5.x`（純 JS、零 WASM） | 搭配瀏覽器原生 WebCodecs / MediaRecorder |
| Real-Time & Offline Audio | Browser Native Web Audio API | `AudioContext` + `OfflineAudioContext` | 零額外 DSP 依賴，預覽與匯出共用相同節點鏈 |
| MP3 Background Encoding | `@breezystack/lamejs` (ESM) | `^1.2.x`（純 JS、執行於 Web Worker） | 本次唯一核准新增之執行期套件；免 COOP/COEP |
| WAV Encoding | Pure TypeScript PCM Writer | 零外部依賴 | 16-bit Stereo RIFF/WAVE 標準封裝 |
| Local Media & Drafts | OPFS + IndexedDB | 原生 Web API（共用 `ca_studio_projects_db` v2） | 原始音檔存 OPFS，專案元資料與共用配樂清單存 IndexedDB |
| Testing / Lint | Vitest + ESLint + TypeScript CLI | 沿用既有 repo 設定 | 嚴禁以 `.skip` 跳過失敗測試 |

## 3. Directory Ownership & Import Boundaries

- `src/features/audio/`：音樂剪輯型別、純時間軸數學、波形 Peaks 快取、Web Audio 混音引擎、WAV/MP3 匯出與 Worker、Zustand 狀態與 UI 元件。
- `src/features/hub/`：Studio Hub 三模式入口首頁（`photo | video | audio`）、`WorkspaceShell`、近期專案草稿庫與跨工作區 `sharedBgmRepository`。
- `src/features/video/`：影片剪輯工作區；音樂工作區僅透過共用 OPFS／IndexedDB `sharedBgmRepository` 契約交付剪輯完成之配樂，**禁止**直接匯入影片工作區內部 store。
- `src/features/adjustment/`：既規劃之 15 項 WebGL2 調色引擎；僅可透過 `src/features/adjustment/index.ts` 公開介面複用。
- **嚴格單向匯入規則**：
  - `src/features/audio/engine/` 與 `workers/` 必須為純 TypeScript 模組，**禁止**匯入 React、Zustand 或 UI 元件。
  - `src/features/audio/components/` 僅透過 `store/` 與 `hooks/` 操作狀態，**禁止**直接操作 `AudioContext`、`OfflineAudioContext`、Worker 或 OPFS。
  - `WorkspaceShell` 僅透過 `React.lazy(() => import('../../audio'))` 掛載音樂工作區，確保首頁與修圖路徑零音訊程式碼負擔。

## 4. Coding Standards & Naming Conventions

- **檔案命名**：React 元件採 `PascalCase.tsx`；純邏輯、store、hooks 與型別採 `camelCase.ts`；Web Worker 檔採 `*.worker.ts`；單元測試置於 `__tests__/*.test.ts`。
- **時間與音量單位**：時間軸欄位一律使用**毫秒整數（`ms`，後綴 `Ms`）**；音量線性增益為 `[0, 2.0]`（`1.0` = 0 dB）；EQ 增益為分貝 `[-12, +12]` dB；聲像 `pan` 為 `[-1.0, 1.0]`。
- **錯誤處理模式**：所有引擎、儲存與匯出函式統一回傳判別聯集 `Result<T, AudioError>`（`{ ok: true; value: T } | { ok: false; error: AudioError }`），禁止空白 `catch {}`。

## 5. Non-Negotiable Guardrails (Do's and Don'ts)

**NEVER（嚴格禁止）**：
- **NEVER** 引入 `FFmpeg.wasm` 或要求伺服器開啟 `COOP / COEP` 標頭。
- **NEVER** 在主執行緒同步執行 MP3 編碼迴圈（必須在 `mp3Encoder.worker.ts` 以 `Transferable` 分塊執行，避免畫面卡死）。
- **NEVER** 於每次 Split 片段時複製完整 `AudioBuffer`（必須以 `mediaAssetId` 參考計數共用解碼快取，避免 12 軌 30 分鐘專案爆記憶體）。
- **NEVER** 在渲染波形 Canvas 時繪製整個 30 分鐘音軌（必須僅繪製可視視窗 `[viewportStartMs, viewportEndMs]` 的虛擬化 Peaks 區間）。
- **NEVER** 破壞既有修圖工作室、15 項調色頁面或影片剪輯工作區的功能與資料契約。

**ALWAYS（強制遵守）**：
- **ALWAYS** 在動工前盤點既有 CA Studio 專案的 `StudioHubPage`、`WorkspaceShell`、`projectRepository` 與影片工作區 BGM 入口，確保無縫擴充為三模式。
- **ALWAYS** 在預覽（`AudioContext`）與離線混音（`OfflineAudioContext`）共用同一份 DSP 節點建構函式 `scheduleTrackPlaybackGraph()`，確保所聽即所得。
- **ALWAYS** 在退出音樂工作區或移除最後一個引用某 `mediaAssetId` 的片段時，釋放對應 `AudioBuffer`、關閉 `AudioContext` 並終止閒置 Worker。
- **ALWAYS** 僅於通過 `docs/dev-plan/audio-studio/VERIFICATION.md` 對應 Done Gate（Exit Code `0`）後，才更新 `docs/dev-plan/audio-studio/TASKS.md` 核取方塊。

## 6. Agent Execution & Verification Protocol (Antigravity-Specific)

1. 啟動後立即進入 `/plan` 模式，產出 **Phase 0 與 Phase 1** 的 Implementation Plan Artifact 後**停止並等待使用者回覆 `Proceed`**，嚴禁未審核即修改檔案。
2. 嚴格依照 `docs/dev-plan/audio-studio/TASKS.md` 依賴順序執行；僅對 `[PARALLEL-SAFE: Group X]` 且檔案不重疊的任務派發平行 Subagent。
3. 每個 Phase 結束須於 Terminal 執行 `docs/dev-plan/audio-studio/VERIFICATION.md` 對應指令並確認 Exit Code `0`。
4. UI 變更必須透過 Antigravity Browser 於 Desktop（`1440x900`）、Tablet（`768x1024`）與 Mobile（`390x844`）視口驗收且 Console 零錯誤。

## 7. Essential Commands Quick Reference

```bash
# 安裝依賴（含核准之 @breezystack/lamejs）
npm install

# 啟動開發伺服器（供 Antigravity Browser 驗證）
npm run dev

# 靜態型別檢查
npx tsc --noEmit

# 程式碼規範檢查
npm run lint

# 執行 Audio 與 Hub 模組單元測試
npx vitest run src/features/audio src/features/hub

# 正式建置驗證
npm run build
```
