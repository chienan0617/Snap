# CA Studio — Slides Studio Implementation Tasks (`TASKS.md`)

## 1. Execution Rules & Parallelization Legend

- 核取方塊狀態：`- [ ]` Pending、`- [/]` In Progress、`- [x]` Verified Done。
- 並行標記：
  - `[SEQUENTIAL]`：具下游依賴或觸及共用檔案，必須單獨循序執行。
  - `[PARALLEL-SAFE: Group X]`：檔案完全不重疊，可派發平行 Subagent 同步實作。
- **強制規則**：Phase N 尚未通過 `docs/dev-plan/VERIFICATION.md` 對應 Gate（Exit Code `0`）前，禁止開始 Phase N+1。

## 2. Phase Overview & Dependency Graph

```mermaid
flowchart LR
    P0["Phase 0: Repo Audit & Dependencies"] --> P1["Phase 1: Core Geometry, Charts & Templates"]
    P1 --> P2["Phase 2: Slides Store & Hub Asset Vault"]
    P1 --> P3["Phase 3: PPTX / PDF / PNG-ZIP Exporters"]
    P2 --> P4["Phase 4: Canva-Style Editor UI & Stage"]
    P3 --> P4
    P4 --> P5["Phase 5: Present Mode, Animations & Hub Integration"]
    P5 --> P6["Phase 6: Automated & Dual-Viewport Browser QA"]
```

| Phase | Name | Goal | Task IDs | Parallel Subagent Groups | Phase Gate |
| --- | --- | --- | --- | --- | --- |
| Phase 0 | Repo Audit & Deps | 盤點既有 Hub 結構、安裝 4 個純前端匯出套件並建立核心型別與常數 | `T0.1`, `T0.2` | None | `tsc --noEmit && npm run build` 通過 |
| Phase 1 | Geometry, Charts & Templates | 完成邏輯座標／磁吸純函數、SVG 圖表幾何引擎與 6 套毛玻璃／極簡範本 | `T1.1`, `T1.2`, `T1.3` | `Group A` (`T1.1`, `T1.2`, `T1.3`) | `vitest run src/features/slides` 通過 |
| Phase 2 | Store & Studio Asset Vault | 完成簡報 50 步 Undo/Redo Store 與跨區 `studioAssetVault`（貼圖／照片／影片／配樂） | `T2.1`, `T2.2` | `Group B` (`T2.1`, `T2.2`) | `vitest run src/features/slides src/features/hub` 通過 |
| Phase 3 | Three-Format Exporters | 完成 JSON->PPTX 原生匯出器、離屏光柵化器、PDF 與 PNG-ZIP 匯出器 | `T3.1`, `T3.2`, `T3.3` | `Group C` (`T3.1`, `T3.2`) | `pptxExporter.test.ts` + `tsc --noEmit` 通過 |
| Phase 4 | Canva-Style Editor UI | 完成縮放舞台、8 類元素渲染、多選磁吸手勢、素材抽屜、屬性／圖層面板與縮圖列 | `T4.1`, `T4.2`, `T4.3`, `T4.4`, `T4.5` | `Group D` (`T4.1`, `T4.2`, `T4.3`) | `tsc --noEmit && npm run lint` 通過 |
| Phase 5 | Present Mode & Hub Shell | 完成全螢幕放映模式（轉場／入場動畫／雷射點／影音）、匯出彈窗與四合一 Studio Hub 掛載 | `T5.1`, `T5.2`, `T5.3` | `Group E` (`T5.1`, `T5.2`) | `tsc --noEmit && npm run lint && npm run build` 通過 |
| Phase 6 | QA & Browser Verification | 執行全套單元測試與 Antigravity Browser 雙端 8 條 User Journeys 驗收 | `T6.1`, `T6.2` | None | `VERIFICATION.md` 全數通過 |

---

## 3. Detailed Phase & Atomic Task Breakdown

### Phase 0: Repo Audit & Core Contracts

#### - [x] `T0.1`: 盤點既有四區結構並安裝匯出依賴套件

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `None`
- **Files**:
  - `MODIFY`: `package.json`（新增核准套件：`pptxgenjs`, `jspdf`, `html-to-image`, `jszip`）
- **Contracts Referenced**: `AGENTS.md` Section 2.
- **Signatures to Implement**:
  - N/A（依賴安裝與盤點）
- **Step-by-Step Implementation Logic**:
  1. 盤點既有 `src/features/hub/`、SAM 2.1 貼圖 IndexedDB 位置、`sharedBgmRepository` 與 `CA_logo` 資產路徑。
  2. 執行 `npm install pptxgenjs jspdf html-to-image jszip` 並驗證 Vite build 無 Node polyfill 錯誤。
- **Edge Cases & Error Handling**:
  - 若 `pptxgenjs` 於 Vite 瀏覽器打包觸發 `node:fs` 警告，於 Vite config 確認使用瀏覽器 ESM 入口。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run build` 退出碼為 `0`。

#### - [x] `T0.2`: 建立簡報型別契約與版面常數

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T0.1`
- **Files**:
  - `CREATE`: `src/features/slides/types/slides.types.ts`
  - `CREATE`: `src/features/slides/constants/slideConfig.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.1 (`SlideDeckPayload`, `SlidePage`, `SlideElement` 8 類聯集).
- **Signatures to Implement**:
  - Export all slide interfaces and `SLIDE_LOGICAL_SIZES`, `MAX_SLIDES_PER_DECK = 60`, `SLIDE_FONTS`, `TRANSITION_OPTIONS`, `ANIMATION_OPTIONS`.
- **Step-by-Step Implementation Logic**:
  1. 完整撰寫 8 類元素判別聯集、轉場、入場動畫、備忘稿與錯誤碼型別。
  2. 定義 `16:9`（`1920x1080`）、`4:3`（`1440x1080`）、`9:16`（`1080x1920`）、`1:1`（`1080x1080`）邏輯尺寸與對應 PPTX 英吋尺寸。
- **Edge Cases & Error Handling**:
  - 全部常數加上 `as const` 確保型別嚴格推導。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit` 退出碼為 `0`。

---

### Phase 1: Pure Geometry, Charts & Templates

#### - [x] `T1.1`: 實作邏輯座標、磁吸對齊與群組幾何純函數

- **Concurrency**: `[PARALLEL-SAFE: Group A]`
- **Depends On**: `T0.2`
- **Files**:
  - `CREATE`: `src/features/slides/engine/slideGeometry.ts`
  - `CREATE`: `src/features/slides/__tests__/slideGeometry.test.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 6 (`slideGeometry.ts`).
- **Signatures to Implement**:
  - Export `getSlideLogicalSize`, `pxToInches`, `computeSelectionBounds`, `computeSnapGuides`, `screenDeltaToLogical`.
- **Step-by-Step Implementation Logic**:
  1. `computeSnapGuides` 檢查移動中元素之左／中／右與上／中／下邊界，對畫布中線與所有同頁其他元素邊界在 `thresholdPx = 8` 內自動磁吸並回傳 `AlignmentGuide[]`。
  2. `pxToInches` 精準將邏輯像素換算為 PPTX 英吋（`16:9` 基準寬 `10 in`）。
  3. 撰寫單元測試驗證縮放換算、多選包圍盒、中心磁吸與 PPTX 英吋精度。
- **Edge Cases & Error Handling**:
  - `stageScale <= 0` 時防呆以 `1` 計算避免除以零。
- **Done Gate (Observable Verification)**:
  - `npx vitest run src/features/slides/__tests__/slideGeometry.test.ts` 全數通過。

#### - [x] `T1.2`: 實作原生 SVG 數據圖表幾何建構器

- **Concurrency**: `[PARALLEL-SAFE: Group A]`
- **Depends On**: `T0.2`
- **Files**:
  - `CREATE`: `src/features/slides/engine/chartSvgBuilder.ts`
  - `CREATE`: `src/features/slides/__tests__/chartSvgBuilder.test.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 6 (`chartSvgBuilder.ts`).
- **Signatures to Implement**:
  - Export `buildBarChartGeometry`, `buildLineChartPath`, `buildPieChartSlices`.
- **Step-by-Step Implementation Logic**:
  1. 實作零外部依賴之柱狀圖矩形、折線圖點座標與圓餅圖 SVG Arc 路徑純函數。
  2. 撰寫單元測試覆蓋全 0 數值、單筆資料與負值保護。
- **Edge Cases & Error Handling**:
  - 所有數值總和為 `0` 時，圓餅圖安全回傳空切片陣列而不產出 `NaN` SVG Path。
- **Done Gate (Observable Verification)**:
  - `npx vitest run src/features/slides/__tests__/chartSvgBuilder.test.ts` 全數通過。

#### - [x] `T1.3`: 建立 6 套精選毛玻璃／極簡主題簡報範本庫

- **Concurrency**: `[PARALLEL-SAFE: Group A]`
- **Depends On**: `T0.2`
- **Files**:
  - `CREATE`: `src/features/slides/constants/slideTemplates.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 1 (6 套範本：封面、目錄、雙欄對比、數據圖表、圖片展示、結尾).
- **Signatures to Implement**:
  - `export interface SlideTemplateSpec { id: string; nameZh: string; category: string; buildPage: (ratio: SlideAspectRatio) => SlidePage }`
  - `export const SLIDE_TEMPLATES: ReadonlyArray<SlideTemplateSpec>`
- **Step-by-Step Implementation Logic**:
  1. 撰寫 6 套開箱即用之毛玻璃與現代極簡投影片工廠函式，每次呼叫皆產生全新元素 UUID。
  2. 確保文字、毛玻璃卡片與圖表在 `16:9`、`4:3`、`9:16`、`1:1` 比例下皆自動依邏輯寬高自適應排版不溢位。
- **Edge Cases & Error Handling**:
  - 所有範本內建元素座標嚴格落在安全邊距（`>= 6%`）內。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit` 退出碼為 `0`，`SLIDE_TEMPLATES.length >= 6`。

---

### Phase 2: Slides Store & Unified Studio Asset Vault

#### - [x] `T2.1`: 實作跨工作區 Unified Studio Asset Vault

- **Concurrency**: `[PARALLEL-SAFE: Group B]`
- **Depends On**: `T0.2`
- **Files**:
  - `MODIFY`: `src/features/hub/types/project.types.ts`（`ProjectKind` 新增 `'slides'`）
  - `CREATE`: `src/features/hub/storage/studioAssetVault.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.2 (`StudioAssetVault`).
- **Signatures to Implement**:
  - `export function createStudioAssetVault(): StudioAssetVault`
- **Step-by-Step Implementation Logic**:
  1. 聚合讀取：SAM 2.1 去背貼圖庫（既有 IndexedDB 貼圖 store）、修圖工作室近期專案縮圖、影片工作區 OPFS 影片清單與 `sharedBgmRepository` 配樂清單。
  2. 提供延遲解析的 `resolveMediaUrl()` 避免一次將大量影片轉為 ObjectURL。
- **Edge Cases & Error Handling**:
  - 任一來源 store 尚無資料或未初始化時安全回傳空陣列，絕不影響其他分類載入。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T2.2`: 實作 Slides Zustand 狀態與 50 步 Undo/Redo 測試

- **Concurrency**: `[PARALLEL-SAFE: Group B]`
- **Depends On**: `T1.1`, `T1.3`
- **Files**:
  - `CREATE`: `src/features/slides/store/useSlidesStore.ts`
  - `CREATE`: `src/features/slides/__tests__/useSlidesStore.test.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.1 (`SlideDeckPayload`).
- **Signatures to Implement**:
  - `export const useSlidesStore: UseBoundStore<StoreApi<SlidesStoreState & SlidesStoreActions>>`
- **Step-by-Step Implementation Logic**:
  1. 實作投影片管理（新增／套用範本／複製／刪除／排序，上限 60 頁）、元素 CRUD、多選、群組／解散群組、Z-Index 上下移、置頂置底、鎖定／隱藏、剪貼簿複製貼上、備忘稿更新與 50 步 Undo/Redo。
  2. 變更後排程 `800ms` 防抖動自動儲存至 `ProjectRepository`（`kind: 'slides'`）。
  3. 撰寫單元測試覆蓋 60 頁上限、群組／解散、剪貼簿貼上偏移與 Undo/Redo。
- **Edge Cases & Error Handling**:
  - 刪除最後一張投影片時自動保留一張空白頁，確保簡報永不為 0 頁。
- **Done Gate (Observable Verification)**:
  - `npx vitest run src/features/slides/__tests__/useSlidesStore.test.ts` 全數通過。

---

### Phase 3: Three-Format Exporters (PPTX / PDF / PNG-ZIP)

#### - [x] `T3.1`: 實作 JSON AST -> 原生可編輯 PPTX 匯出器與測試

- **Concurrency**: `[PARALLEL-SAFE: Group C]`
- **Depends On**: `T1.1`
- **Files**:
  - `CREATE`: `src/features/slides/exporters/pptxExporter.ts`
  - `CREATE`: `src/features/slides/__tests__/pptxExporter.test.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 6 (`pptxExporter.ts`), `AGENTS.md` Section 5 (可編輯原生物件要求).
- **Signatures to Implement**:
  - `export async function exportDeckToPptx(deck: SlideDeckPayload, title: string, onProgress: (pct: number) => void, signal: AbortSignal): Promise<Result<Blob, SlidesError>>`
- **Step-by-Step Implementation Logic**:
  1. 初始化 `new PptxGenJS()` 並依 `deck.aspectRatio` 設定自訂版面尺寸（`defineLayout`）。
  2. 逐頁依 `zIndex` 升序遍歷非隱藏元素：
     - `text` -> `slide.addText`（保留字體、字級、粗斜、對齊、顏色與背景）。
     - `shape` -> `slide.addShape`（`glass-card` 映射為半透明填色圓角矩形＋細亮邊框）。
     - `image` -> `slide.addImage`（DataURL 或轉為 Base64 寫入，保留長寬與旋轉）。
     - `table` -> `slide.addTable`（原生可編輯儲存格與標題列底色）。
     - `chart` -> `slide.addChart`（原生可編輯柱狀／折線／圓餅圖）。
     - `speakerNotes` -> `slide.addNotes`。
  3. 撰寫單元測試以 Mock `PptxGenJS` 驗證全部元素型別之座標換算與備忘稿映射正確。
- **Edge Cases & Error Handling**:
  - `video/audio` 元素於純瀏覽器 PPTX 匯出時自動插入縮圖／提示佔位框避免損壞 `.pptx` 檔案結構。
- **Done Gate (Observable Verification)**:
  - `npx vitest run src/features/slides/__tests__/pptxExporter.test.ts` 全數通過。

#### - [x] `T3.2`: 實作離屏光柵化器、PDF 與 PNG-ZIP 匯出器

- **Concurrency**: `[PARALLEL-SAFE: Group C]`
- **Depends On**: `T1.1`
- **Files**:
  - `CREATE`: `src/features/slides/exporters/slideRasterizer.ts`
  - `CREATE`: `src/features/slides/exporters/pdfExporter.ts`
  - `CREATE`: `src/features/slides/exporters/pngZipExporter.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 6 (`pdfExporter.ts`, `pngZipExporter.ts`).
- **Signatures to Implement**:
  - `export async function rasterizeSlideNodeToPng(node: HTMLElement, width: number, height: number): Promise<string>`
  - `export async function exportDeckToPdf(...): Promise<Result<Blob, SlidesError>>`
  - `export async function exportDeckToPngZip(...): Promise<Result<Blob, SlidesError>>`
- **Step-by-Step Implementation Logic**:
  1. `slideRasterizer` 使用 `html-to-image` `toPng`（`pixelRatio: 2`, `cacheBust: true`）擷取無編輯控制框之乾淨投影片節點。
  2. `pdfExporter` 依 `aspectRatio` 建立對應寬高之 `jsPDF`，逐頁寫入高解析 PNG 並回報進度；每頁檢查 `signal.aborted`。
  3. `pngZipExporter` 使用 `JSZip` 寫入 `slide-01.png` ... `slide-NN.png` 並產出 `.zip` Blob。
- **Edge Cases & Error Handling**:
  - 單頁擷取失敗時回傳附頁碼之 `RASTERIZE_FAILED` 錯誤。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T3.3`: 驗證三格式匯出整合型別與錯誤契約

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T3.1`, `T3.2`
- **Files**:
  - `CREATE`: `src/features/slides/components/SlidesExportModal.tsx`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.1 (`SlidesExportFormat`).
- **Signatures to Implement**:
  - `export function SlidesExportModal(props: { isOpen: boolean; onClose: () => void; rasterizeSlideById: (slideId: string) => Promise<string> }): JSX.Element | null`
- **Step-by-Step Implementation Logic**:
  1. 提供「可編輯 PPTX」、「高清 PDF」、「逐頁 PNG (ZIP)」三選一毛玻璃卡片、匯出進度條、取消按鈕與完成下載觸發。
- **Edge Cases & Error Handling**:
  - 匯出期間禁用關閉背景點擊，僅允許點擊「取消匯出」觸發 `AbortController.abort()`。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

---

### Phase 4: Canva-Style Editor UI & Interactive Stage

#### - [x] `T4.1`: 實作畫布手勢、磁吸與 IME 防誤觸快捷鍵 Hooks

- **Concurrency**: `[PARALLEL-SAFE: Group D]`
- **Depends On**: `T2.2`
- **Files**:
  - `CREATE`: `src/features/slides/hooks/useStageTransform.ts`
  - `CREATE`: `src/features/slides/hooks/useSlidesShortcuts.ts`
- **Contracts Referenced**: `AGENTS.md` Section 5 (IME `isComposing` 保護), `ARCHITECTURE.md` Section 6.
- **Signatures to Implement**:
  - `export function useStageTransform(containerRef: RefObject<HTMLElement>, ratio: SlideAspectRatio): StageTransformHandle`
  - `export function useSlidesShortcuts(isEditingText: boolean): void`
- **Step-by-Step Implementation Logic**:
  1. `useStageTransform` 以 `ResizeObserver` 動態計算 `stageScale`，處理元素拖曳、8 向縮放把手、旋轉把手與即時磁吸參考線更新。
  2. `useSlidesShortcuts` 綁定 `Cmd/Ctrl+Z/Shift+Z/C/V/D/G`、`Delete`、`Backspace` 與方向鍵 1px/10px 微調，當 `e.isComposing` 或焦點位於輸入框／`contentEditable` 時一律略過。
- **Edge Cases & Error Handling**:
  - 鎖定元素（`locked: true`）忽略拖曳、縮放與刪除快捷鍵。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T4.2`: 實作 8 類元素渲染器與中央縮放畫布舞台

- **Concurrency**: `[PARALLEL-SAFE: Group D]`
- **Depends On**: `T1.2`, `T2.2`
- **Files**:
  - `CREATE`: `src/features/slides/components/SlideElementView.tsx`
  - `CREATE`: `src/features/slides/components/SlideCanvasStage.tsx`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.1 & Section 7.2.
- **Signatures to Implement**:
  - `export function SlideElementView(props: { element: SlideElement; isPresentMode: boolean; isEditingInline: boolean }): JSX.Element | null`
  - `export function SlideCanvasStage(props: { isPresentMode?: boolean }): JSX.Element`
- **Step-by-Step Implementation Logic**:
  1. `SlideElementView` 完整渲染 8 類元素（富文字雙擊原地編輯、毛玻璃卡片 `backdrop-blur`、圖片與去背貼圖、雙擊可編輯儲存格表格、由 `chartSvgBuilder` 驅動之原生 SVG 圖表、內嵌影片與音訊元件）。
  2. `SlideCanvasStage` 渲染依邏輯尺寸精準縮放的畫布、多選群組外框、8 向縮放／旋轉把手與亮色磁吸參考線；右下角依 `watermarkEnabled` 呈現極簡 `CA_logo`。
- **Edge Cases & Error Handling**:
  - 內嵌影片於編輯模式預設暫停並顯示影片徽章，僅於放映模式依 `autoplayInPresent` 播放。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T4.3`: 實作頂部控制列、縮圖列與講者備忘稿欄

- **Concurrency**: `[PARALLEL-SAFE: Group D]`
- **Depends On**: `T2.2`
- **Files**:
  - `CREATE`: `src/features/slides/components/SlidesTopBar.tsx`
  - `CREATE`: `src/features/slides/components/SlideFilmstripPanel.tsx`
  - `CREATE`: `src/features/slides/components/SpeakerNotesBar.tsx`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 7.2.
- **Signatures to Implement**:
  - `export function SlidesTopBar(props: { onBackToHub: () => void; onStartPresent: () => void; onOpenExport: () => void }): JSX.Element`
  - `export function SlideFilmstripPanel(): JSX.Element`
  - `export function SpeakerNotesBar(): JSX.Element`
- **Step-by-Step Implementation Logic**:
  1. `SlidesTopBar`：返回首頁、專案標題、比例切換、Undo/Redo、「放映」按鈕與「匯出」高亮按鈕。
  2. `SlideFilmstripPanel`：以微縮等比預覽顯示所有投影片，支援點擊切換、新增、複製、刪除與上下／左右拖曳排序。
  3. `SpeakerNotesBar`：可收合毛玻璃備忘稿輸入列，即時同步至當前 `SlidePage.speakerNotes`。
- **Edge Cases & Error Handling**:
  - 縮圖列超過 15 頁時平滑捲動至當前作用中投影片。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T4.4`: 實作 Studio 素材抽屜與右側毛玻璃屬性／圖層面板

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T1.3`, `T2.1`, `T2.2`
- **Files**:
  - `CREATE`: `src/features/slides/components/StudioAssetDrawer.tsx`
  - `CREATE`: `src/features/slides/components/SlideInspectorPanel.tsx`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.2 (`StudioAssetVault`).
- **Signatures to Implement**:
  - `export function StudioAssetDrawer(): JSX.Element`
  - `export function SlideInspectorPanel(): JSX.Element`
- **Step-by-Step Implementation Logic**:
  1. `StudioAssetDrawer`：分頁呈現「範本（6 套）」、「文字」、「形狀＆毛玻璃卡」、「表格＆圖表」與「**Studio 素材庫**（子分頁：去背貼圖／修圖作品／影片／配樂）」，點擊或拖曳即插入當前畫布中央。
  2. `SlideInspectorPanel`：依目前選取元素顯示對應樣式控制（字體顏色、毛玻璃模糊度、表格增減行列、圖表標籤與數值編輯器、入場動畫類型與延遲）；未選取元素時顯示「投影片背景」、「切換轉場」與「圖層清單（拖曳 Z-Index、隱藏、鎖定）」。
- **Edge Cases & Error Handling**:
  - Studio 素材庫某分類為空時顯示清楚提示（如「尚未製作去背貼圖，可前往修圖工作室建立」）。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T4.5`: 組裝 SlidesStudioPage 與公開匯出入口

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T3.3`, `T4.1`, `T4.2`, `T4.3`, `T4.4`
- **Files**:
  - `CREATE`: `src/features/slides/components/SlidesStudioPage.tsx`
  - `CREATE`: `src/features/slides/index.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 3 & Section 7.2.
- **Signatures to Implement**:
  - `export function SlidesStudioPage(props: { projectId: string }): JSX.Element`
- **Step-by-Step Implementation Logic**:
  1. 組裝所有編輯元件、離屏光柵化容器（供 PDF / PNG-ZIP 匯出逐頁擷取）與 `SlidesExportModal`。
  2. 卸載或返回首頁時自動保存最後草稿與第一頁縮圖至 `ProjectRepository`。
- **Edge Cases & Error Handling**:
  - 響應式切換於 `< 1024px` 自動將左右抽屜收合為底部毛玻璃按鈕觸發。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

---

### Phase 5: Present Mode & Quad-Mode Hub Integration

#### - [x] `T5.1`: 實作全螢幕簡報放映模式（轉場、入場動畫、雷射點與影音）

- **Concurrency**: `[PARALLEL-SAFE: Group E]`
- **Depends On**: `T4.2`
- **Files**:
  - `CREATE`: `src/features/slides/components/SlidePresentOverlay.tsx`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 2.3 (Present Mode State Machine).
- **Signatures to Implement**:
  - `export function SlidePresentOverlay(props: { isOpen: boolean; onClose: () => void }): JSX.Element | null`
- **Step-by-Step Implementation Logic**:
  1. 進入時呼叫 Fullscreen API（不支援時以 `fixed inset-0 z-50` 滿版降級），隱藏所有編輯控制框。
  2. 支援鍵盤左右／空白鍵翻頁、ESC 退出、底部懸浮半透明導覽列（頁碼、雷射指示點開關、檢視備忘稿開關）與 CSS 轉場／元素入場動畫依 `order` 觸發。
  3. 退出放映或換頁時強制暫停上一頁所有內嵌 `<video>` 與 `<audio>`。
- **Edge Cases & Error Handling**:
  - 滑鼠靜止 3 秒後自動隱藏放映控制列，移動滑鼠即恢復。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T5.2`: 升級 Studio Hub 為四合一入口首頁並掛載懶載入簡報工作區

- **Concurrency**: `[PARALLEL-SAFE: Group E]`
- **Depends On**: `T2.1`, `T4.5`
- **Files**:
  - `MODIFY`: `src/features/hub/store/useHubStore.ts`
  - `MODIFY`: `src/features/hub/components/StudioHubPage.tsx`
  - `MODIFY`: `src/features/hub/components/WorkspaceShell.tsx`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 7.1.
- **Signatures to Implement**:
  - Extend `StudioHubPage` to 4 glassmorphism hero cards (修圖工作室 / 影片剪輯 / 音樂剪輯 / 簡報設計) and lazy-load `SlidesStudioPage` inside `WorkspaceShell`.
- **Step-by-Step Implementation Logic**:
  1. 更新 `StudioHubPage` 主卡片網格為桌機 4 欄（或 2x2 對稱毛玻璃卡片）、手機 2x2 精簡卡片，近期專案篩選列加入「簡報」。
  2. 於 `WorkspaceShell` 掛載 `React.lazy(() => import('../../slides'))` 與毛玻璃 `<Suspense>`。
- **Edge Cases & Error Handling**:
  - 確認 `pptxgenjs`、`jspdf`、`jszip` 僅被打包進簡報懶載入 chunk，不增加首頁與修圖初次載入體積。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint && npm run build` 退出碼為 `0`。

#### - [x] `T5.3`: 將 SlidePresentOverlay 串接至 SlidesStudioPage

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T4.5`, `T5.1`, `T5.2`
- **Files**:
  - `MODIFY`: `src/features/slides/components/SlidesStudioPage.tsx`（掛載 `<SlidePresentOverlay />` 並綁定頂部「放映」按鈕）
- **Contracts Referenced**: `ARCHITECTURE.md` Section 2.3.
- **Signatures to Implement**:
  - Wire `isPresenting` state between `SlidesTopBar` and `SlidePresentOverlay`.
- **Edge Cases & Error Handling**:
  - 按下 `Escape` 退出瀏覽器原生 Fullscreen 時同步將 `isPresenting` 設為 `false`。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint && npm run build` 退出碼為 `0`。

---

### Phase 6: Automated & Dual-Viewport Browser QA

#### - [ ] `T6.1`: 執行全套單元測試與 Bundle 拆分檢查

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T5.3`
- **Files**:
  - `MODIFY`: `src/features/slides/__tests__/*.test.ts`（補強回歸測試）
- **Contracts Referenced**: `VERIFICATION.md` Section 2 & Section 5.
- **Signatures to Implement**:
  - N/A（測試驗證）
- **Step-by-Step Implementation Logic**:
  1. 執行 `npx tsc --noEmit && npm run lint && npx vitest run src/features/slides src/features/hub && npm run build`。
  2. 確認 `dist/` 中簡報與匯出套件正確拆分至獨立懶載入 chunk。
- **Edge Cases & Error Handling**:
  - 零錯誤、零跳過測試。
- **Done Gate (Observable Verification)**:
  - 全套 Terminal 指令退出碼為 `0`。

#### - [ ] `T6.2`: 執行 Antigravity Browser 雙端視覺與端對端簡報驗收

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T6.1`
- **Files**:
  - *(僅驗收；若發現視覺或互動缺陷則修正後重跑 Gate)*
- **Contracts Referenced**: `VERIFICATION.md` Section 4.
- **Signatures to Implement**:
  - N/A（瀏覽器實機驗收）
- **Step-by-Step Implementation Logic**:
  1. 啟動 `npm run dev`，依序於 `1440x900`、`768x1024` 與 `390x844` 視口跑完 `VERIFICATION.md` Section 4 全部 8 條 User Journeys。
  2. 確認 `.pptx`、`.pdf` 與 `.zip` 三種匯出皆成功觸發下載且 Console 零錯誤。
- **Edge Cases & Error Handling**:
  - 驗證中文輸入法組字期間按 `Backspace` 不會誤刪整個文字盒。
- **Done Gate (Observable Verification)**:
  - `VERIFICATION.md` Section 4 全部 8 條 Journey 全數通過並保存截圖紀錄。

---

## 4. File-to-Task Coverage Matrix

| File Path | Creating Task | Modifying Tasks | Notes |
| --- | --- | --- | --- |
| `package.json` | *(Existing)* | `T0.1` | 新增 `pptxgenjs`, `jspdf`, `html-to-image`, `jszip` |
| `src/features/hub/types/project.types.ts` | *(Existing)* | `T2.1` | 擴充 `'slides'` |
| `src/features/hub/storage/studioAssetVault.ts` | `T2.1` | — | 四區跨模式素材保險箱 |
| `src/features/hub/store/useHubStore.ts` | *(Existing)* | `T5.2` | 支援 `'slides'` 視圖 |
| `src/features/hub/components/StudioHubPage.tsx` | *(Existing)* | `T5.2` | 四合一毛玻璃入口首頁 |
| `src/features/hub/components/WorkspaceShell.tsx` | *(Existing)* | `T5.2` | 懶載入掛載 `SlidesStudioPage` |
| `src/features/slides/types/slides.types.ts` | `T0.2` | — | 8 類元素與簡報 AST 契約 |
| `src/features/slides/constants/slideConfig.ts` | `T0.2` | — | 比例尺寸與 60 頁護欄常數 |
| `src/features/slides/engine/slideGeometry.ts` | `T1.1` | — | 座標換算、磁吸與群組幾何 |
| `src/features/slides/__tests__/slideGeometry.test.ts` | `T1.1` | `T6.1` | 幾何與磁吸單元測試 |
| `src/features/slides/engine/chartSvgBuilder.ts` | `T1.2` | — | 柱狀／折線／圓餅 SVG 引擎 |
| `src/features/slides/__tests__/chartSvgBuilder.test.ts` | `T1.2` | `T6.1` | 圖表幾何單元測試 |
| `src/features/slides/constants/slideTemplates.ts` | `T1.3` | — | 6 套毛玻璃／極簡主題範本 |
| `src/features/slides/store/useSlidesStore.ts` | `T2.2` | — | 簡報狀態與 50 步 Undo/Redo |
| `src/features/slides/__tests__/useSlidesStore.test.ts` | `T2.2` | `T6.1` | 狀態機單元測試 |
| `src/features/slides/exporters/pptxExporter.ts` | `T3.1` | — | 原生可編輯 PPTX 匯出器 |
| `src/features/slides/__tests__/pptxExporter.test.ts` | `T3.1` | `T6.1` | PPTX 映射契約測試 |
| `src/features/slides/exporters/slideRasterizer.ts` | `T3.2` | — | 離屏高解析 PNG 光柵化 |
| `src/features/slides/exporters/pdfExporter.ts` | `T3.2` | — | 高清 PDF 匯出器 |
| `src/features/slides/exporters/pngZipExporter.ts` | `T3.2` | — | 逐頁 PNG 打包 ZIP 匯出器 |
| `src/features/slides/components/SlidesExportModal.tsx` | `T3.3` | — | 三格式匯出彈窗 |
| `src/features/slides/hooks/useStageTransform.ts` | `T4.1` | — | 縮放舞台與拖曳磁吸手勢 |
| `src/features/slides/hooks/useSlidesShortcuts.ts` | `T4.1` | — | IME 防誤觸快捷鍵 |
| `src/features/slides/components/SlideElementView.tsx` | `T4.2` | — | 8 類元素渲染元件 |
| `src/features/slides/components/SlideCanvasStage.tsx` | `T4.2` | — | 中央邏輯座標舞台 |
| `src/features/slides/components/SlidesTopBar.tsx` | `T4.3` | — | 頂部控制列 |
| `src/features/slides/components/SlideFilmstripPanel.tsx` | `T4.3` | — | 多頁縮圖拖曳排序列 |
| `src/features/slides/components/SpeakerNotesBar.tsx` | `T4.3` | — | 講者備忘稿欄 |
| `src/features/slides/components/StudioAssetDrawer.tsx` | `T4.4` | — | 範本與跨區 Studio 素材抽屜 |
| `src/features/slides/components/SlideInspectorPanel.tsx` | `T4.4` | — | 樣式、動畫、圖表與圖層面板 |
| `src/features/slides/components/SlidesStudioPage.tsx` | `T4.5` | `T5.3` | 簡報主容器（循序掛載放映層） |
| `src/features/slides/index.ts` | `T4.5` | — | 模組公開匯出入口 |
| `src/features/slides/components/SlidePresentOverlay.tsx` | `T5.1` | — | 全螢幕簡報放映模式 |
