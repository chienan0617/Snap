# CA Studio — Quad-Mode Agent Workspace Rules (`AGENTS.md`)

## 1. Project Identity & Mission

**CA Studio** 為響應式網頁「圖／影／音／簡報」四模式全能創作平台（React + TypeScript + Vite + Tailwind CSS 毛玻璃設計語言），整合 **Studio Hub 四合一首頁**、**修圖工作室**、**影片剪輯**、**音樂剪輯** 與 **Canva 等級簡報設計工作台（Slides Studio）**，並透過 **Unified Studio Asset Vault** 讓去背貼圖、修圖成品、影片與配樂在四個工作區間零摩擦複用。

深度規格文件（實作前必讀）：
- Slides Studio（目前里程碑）：
  - `@docs/dev-plan/slides-studio/ARCHITECTURE.md`
  - `@docs/dev-plan/slides-studio/TASKS.md`
  - `@docs/dev-plan/slides-studio/VERIFICATION.md`
- Audio Studio（既有紀錄）：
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
| Styling / UI | Tailwind CSS + Lucide React | 沿用既有 Editorial Obsidian Darkroom 毛玻璃 Design Tokens (`DESIGN.md`) | `backdrop-filter: blur()` + 細亮邊框，零紫色漸層 |
| State Management | Zustand | 沿用既有版本 | Hub、Photo、Video、Audio、Slides 五區狀態嚴格隔離 |
| Stage Architecture | Normalized JSON AST + DOM/SVG Scaled Stage | 零額外 Canvas 框架依賴 | 邏輯座標系 `1920x1080`（依比例換算），原生支援毛玻璃、IME 與影音 |
| PPTX Export | `pptxgenjs` | `^3.12.x`（純前端） | 核准新增：將 JSON AST 直接轉為可編輯原生 `.pptx` |
| PDF Export | `jspdf` | `^2.5.x`（純前端） | 核准新增：組裝逐頁高解析 PDF |
| PNG Rasterizer & ZIP | `html-to-image` + `jszip` | `^1.11.x` / `^3.10.x` | 核准新增：將投影片舞台光柵化為 PNG 並打包 `.zip` |
| Local Persistence | OPFS + IndexedDB (`ca_studio_projects_db`) | 原生 Web API | 簡報草稿與跨區素材索引存 IndexedDB，大檔影音存 OPFS |
| Testing / Lint | Vitest + ESLint + TypeScript CLI | 沿用既有 repo 設定 | 嚴禁以 `.skip` 跳過失敗測試 |

## 3. Directory Ownership & Import Boundaries

- `src/features/slides/`：簡報工作區全部型別、純幾何／對齊／範本引擎、三格式匯出引擎（PPTX / PDF / PNG-ZIP）、Zustand 狀態與 UI 元件。
- `src/features/hub/`：四模式 Studio Hub 首頁（`photo | video | audio | slides`）、`WorkspaceShell`、`hashRouter` 與跨區 `studioAssetVault.ts`。
- `src/features/audio/`、`src/features/video/`、`src/features/adjustment/`：既有音訊、影片與 15 項調色工作區，維持既定契約與隔離。
- **嚴格單向匯入規則**：
  - `src/features/slides/engine/` 與 `exporters/` 必須為純 TypeScript 模組，**禁止**匯入 React、Zustand 或 UI 元件（`slideRasterizer` 僅接收 DOM 節點參考）。
  - `src/features/slides/components/` 僅透過 `store/` 與 `hooks/` 讀取狀態，**禁止**直接呼叫 `pptxgenjs`、`jspdf`、OPFS 或 IndexedDB（透過 exporters / hooks / services 呼叫）。
  - 簡報工作區僅透過 `src/features/hub/storage/studioAssetVault.ts` 讀取去背貼圖、修圖成品、影片與配樂，**禁止**直接匯入其他工作區的內部 store。
  - `WorkspaceShell` 僅透過 `React.lazy(() => import('../../slides'))` 掛載簡報工作區，確保首頁與其他工作區零簡報套件負擔。

## 4. Coding Standards & Naming Conventions

- **檔案命名**：React 元件採 `PascalCase.tsx`；純邏輯、store、hooks、exporters 與型別採 `camelCase.ts`；單元測試置於 `__tests__/*.test.ts`。
- **座標與單位**：所有投影片元素一律使用**邏輯畫布像素座標**（以 `16:9` `1920x1080` 為基準；`4:3` `1440x1080`、`9:16` `1080x1920`、`1:1` `1080x1080`），嚴禁儲存受視窗縮放影響的 CSS 螢幕像素。
- **PPTX 單位換算**：匯出 `.pptx` 時統一透過 `pxToInches(px, slideWidthPx, slideWidthInches)` 純函數轉換，確保 16:9（`10 x 5.625 in`）與其他比例位置誤差 `< 1px`。
- **錯誤處理模式**：所有引擎與匯出函式統一回傳判別聯集 `Result<T, SlidesError>`，禁止空白 `catch {}`。

## 5. Non-Negotiable Guardrails (Do's and Don'ts)

**NEVER（嚴格禁止）**：
- **NEVER** 將螢幕縮放比例（`stageScale`）寫入元素的持久化座標 `x / y / width / height`。
- **NEVER** 於匯出 PPTX 時把文字、表格或圖表壓扁成死圖片（文字盒、形狀、表格與圖表必須匯出為 PowerPoint／Google Slides 可編輯原生物件；毛玻璃卡轉為半透明可編輯圓角矩陣＋細亮邊框，影音轉為預覽佔位卡）。
- **NEVER** 在未確認使用者輸入法組字結束（`isComposing === true`）時觸發快捷鍵（如 `Delete` / `Backspace` 刪除物件）。
- **NEVER** 破壞既有修圖、15 項調色、SAM 2.1 去背、影片剪輯或音樂剪輯的任何現有功能與資料表。

**ALWAYS（強制遵守）**：
- **ALWAYS** 在動工前盤點既有 CA Studio 專案的 `StudioHubPage`、`WorkspaceShell`、IndexedDB 版本與去背貼圖儲存位置。
- **ALWAYS** 確保所有匯出流程支援進度回報與 `AbortSignal` 取消，並在結束後釋放暫時建立的離屏 DOM 與 ObjectURL。
- **ALWAYS** 在進入全螢幕放映模式（Present Mode）時停止編輯控制框渲染，並於退出放映時自動暫停所有內嵌 `<video>` 與 `<audio>`。
- **ALWAYS** 僅於通過 `docs/dev-plan/slides-studio/VERIFICATION.md` 對應 Done Gate（Exit Code `0`）後，才更新 `docs/dev-plan/slides-studio/TASKS.md` 核取方塊。

## 6. Agent Execution & Verification Protocol (Antigravity-Specific)

1. 嚴格依照 `docs/dev-plan/slides-studio/TASKS.md` 依賴順序執行；僅對 `[PARALLEL-SAFE: Group X]` 且檔案不重疊的任務派發平行 Subagent。
2. 每個 Phase 結束須於 Terminal 執行 `docs/dev-plan/slides-studio/VERIFICATION.md` 對應指令並確認 Exit Code `0`。
3. UI 變更必須透過 Antigravity Browser 於 Desktop（`1440x900`）、Tablet（`768x1024`）與 Mobile（`390x844`）視口驗收且 Console 零錯誤。

## 7. Essential Commands Quick Reference

```bash
# 安裝依賴（含核准之 pptxgenjs, jspdf, html-to-image, jszip）
npm install

# 啟動開發伺服器（供 Antigravity Browser 驗證）
npm run dev

# 靜態型別檢查
npx tsc --noEmit

# 程式碼規範檢查
npm run lint

# 執行 Slides 與 Hub 模組單元測試
npx vitest run src/features/slides src/features/hub

# 正式建置驗證
npm run build
```
