# CA Studio — Slides Studio Architecture (`ARCHITECTURE.md`)

## 1. Executive Scope & Architectural Goals

### In Scope（本次交付範圍）
- **Studio Hub 升級為四模式首頁**：於毛玻璃首頁並列呈現「修圖工作室」、「影片剪輯」、「音樂剪輯」與「**簡報設計**」四大主入口卡片；近期專案區新增「簡報」篩選與續編／刪除。
- **Unified Studio Asset Vault（跨區素材保險箱）**：於簡報左側毛玻璃抽屜直接瀏覽並拖曳插入 CA Studio 各工作區產出：SAM 2.1 去背貼圖庫、近期修圖作品、影片片段與音樂工作區產出之配樂（Shared BGM）。
- **Canva 等級簡報編輯器（Slides Studio）**：
  - **多頁管理**：新增、複製、刪除、拖曳排序投影片，支援 `16:9`（`1920x1080`）、`4:3`（`1440x1080`）、`9:16`（`1080x1920`）、`1:1`（`1080x1080`）比例切換與單頁背景（純色／漸層／圖片）。
  - **完整元素類型（8 大類）**：富文字盒（字體／字級／粗斜底線／對齊／行距／陰影／底色）、幾何形狀與毛玻璃卡片、圖片與 Studio 去背貼圖、可編輯表格（增減行列與儲存格文字／底色）、原生 SVG 數據圖表（柱狀／折線／圓餅，內建資料編輯表）、內嵌影片（`<video>`）與投影片背景音樂（`<audio>`）。
  - **專業排版操作**：多選（框選／Shift 點選）、群組／解散群組（Group/Ungroup）、磁吸對齊參考線（畫布中線與物件邊緣）、圖層清單（拖曳 Z-Index、隱藏、鎖定）、剪貼簿複製貼上與 50 步 Undo／Redo。
  - **範本與動態放映**：內建 6 套高質感毛玻璃／極簡主題範本（封面、目錄、雙欄對比、數據圖表、圖片展示、結尾）、投影片切換轉場（無／淡入／滑動／縮放）、物件入場動畫（無／淡入／上浮／彈出／滑入，含延遲與時長）、講者備忘稿（Speaker Notes），以及全螢幕放映模式（鍵盤上下左右翻頁、ESC 離開、雷射指示點、同步播放內嵌影片與配樂）。
- **三格式純前端匯出**：
  - **可編輯 `.pptx`**（`pptxgenjs`：由 JSON AST 直接映射為 PowerPoint／Google Slides 原生文字、形狀、圖片、表格與圖表）。
  - **高清 `.pdf`**（`jspdf` ＋ `html-to-image` 高解析逐頁光柵化）。
  - **逐頁高清 `.png` 打包 `.zip`**（`jszip` ＋ `html-to-image`）。

### Explicit Non-Goals（明確排除）
- 不包含多人即時協作（CRDT／WebSocket）或雲端權限分享連結（本期維持 100% 本地 OPFS／IndexedDB）。
- 不包含匯入既有外部 `.pptx` 檔案反向解析（本期專注建立、編輯與匯出 `.pptx`）。
- 不包含 3D 模型內嵌或複雜路徑鋼筆貝茲曲線編輯器。

### Key Architectural Decisions (ADR Summary)

| Decision ID | Topic | Chosen Approach | Alternatives Rejected | Rationale |
| --- | --- | --- | --- | --- |
| `ADR-001` | 舞台渲染核心 | 統一 JSON AST ＋ 固定邏輯座標（`1920x1080`）DOM／SVG CSS `transform: scale()` 縮放舞台 | 純 Canvas 2D（Fabric.js / Konva） | 天然支援毛玻璃 `backdrop-filter`、繁中輸入法 IME、可編輯表格、清晰 SVG 圖表、內嵌 `<video>` 與 60fps CSS 動畫，與 Canva Web 架構一致 |
| `ADR-002` | 三格式匯出雙軌策略 | PPTX 由 JSON AST 直接生成原生可編輯物件（`pptxgenjs`）；PDF 與 PNG-ZIP 透過離屏 DOM 舞台以 `html-to-image` 2x 光柵化 | 全部壓成圖片塞進 PPTX | 確保匯出的 `.pptx` 在 PowerPoint 與 Google Slides 中文字、表格與圖表皆可二次編輯，同時 PDF/PNG 100% 保留毛玻璃視覺質感 |
| `ADR-003` | 跨區素材共享 | 建立唯讀聚合層 `studioAssetVault.ts`，統一查詢 IndexedDB 貼圖庫、近期修圖縮圖、OPFS 影片與 `shared_bgm` | 複製一份檔案進簡報專屬儲存區 | 零重複佔用磁碟空間，並使四個工作區保持單向低耦合 |
| `ADR-004` | 多選與磁吸計算隔離 | 所有碰撞偵測、群組邊界盒、對齊磁吸與邏輯座標轉換抽離為純函數模組 `slideGeometry.ts` | 混寫於 React Pointer Event 元件中 | 可透過 Vitest 精準覆蓋所有座標與磁吸邊界案例，避免拖曳漂移 Bug |

---

## 2. System Context & Architecture Diagrams

### 2.1 System Topology Diagram

```mermaid
flowchart TD
    Shell["WorkspaceShell (hub / photo / video / audio / slides)"]
    Shell --> Hub["StudioHubPage (4 Hero Cards + Recent Projects)"]
    Shell --> SlidesWS["SlidesStudioPage (Lazy Loaded)"]

    Hub <--> ProjRepo["ProjectRepository (IndexedDB v3)"]
    SlidesWS <--> ProjRepo
    SlidesWS --> AssetVault["StudioAssetVault (Stickers / Photos / Videos / Shared BGM)"]
    AssetVault --> PhotoData["Sticker & Photo Stores"]
    AssetVault --> VideoAudioData["OPFS Media & Shared BGM"]

    SlidesWS --> SlidesStore["useSlidesStore (Zustand + 50-Step Undo/Redo)"]
    SlidesStore --> Geom["slideGeometry.ts (Snapping / Group Bounds / Coords)"]
    SlidesStore --> Stage["SlideStageRenderer (Scaled DOM/SVG + Present Mode)"]
    SlidesStore --> ExportHub["SlidesExportCoordinator"]
    ExportHub --> PptxExp["pptxExporter.ts (JSON AST -> pptxgenjs)"]
    ExportHub --> PdfExp["pdfExporter.ts (html-to-image -> jsPDF)"]
    ExportHub --> PngZipExp["pngZipExporter.ts (html-to-image -> JSZip)"]
```

### 2.2 Core Critical-Path Sequence Diagram (Asset Insert -> Edit -> Present -> PPTX/PDF Export)

```mermaid
sequenceDiagram
    participant U as User
    participant UI as SlidesStudioPage
    participant Vault as StudioAssetVault
    participant Store as useSlidesStore
    participant Geom as slideGeometry
    participant Exp as SlidesExportCoordinator

    U->>UI: 開啟左側「Studio 素材」抽屜並拖曳去背貼圖至畫布
    UI->>Vault: listStudioAssets('stickers')
    Vault-->>UI: StickerAssetItem[]
    U->>UI: 拖曳並縮放貼圖、新增文字盒與柱狀圖
    UI->>Geom: computeSnapGuides(movingBox, siblingBoxes, slideSize)
    Geom-->>UI: snappedPosition + alignmentGuides[]
    UI->>Store: commitElementTransform() (推入 Undo Stack & 自動存檔)

    U->>UI: 點擊「放映」進入全螢幕 Present Mode
    UI->>UI: 隱藏編輯框、套用轉場與入場動畫、啟動內嵌影音與雷射點

    U->>UI: 點擊「匯出」選擇 PPTX / PDF / PNG-ZIP
    alt 匯出可編輯 PPTX
        UI->>Exp: exportToPptx(deck, onProgress, signal)
        Exp->>Exp: 逐頁將 JSON AST 轉為原生 Text/Shape/Image/Table/Chart + Notes
        Exp-->>UI: 下載 .pptx
    else 匯出 PDF 或 PNG-ZIP
        UI->>Exp: exportRasterized(deck, format, onProgress, signal)
        loop 逐頁渲染離屏 1920x1080 舞台
            Exp->>Exp: html-to-image -> 寫入 jsPDF 或 JSZip
            Exp-->>UI: onProgress(pageIndex / total)
        end
        Exp-->>UI: 下載 .pdf 或 .zip
    end
```

### 2.3 Editor & Presentation State Machine Diagram

```mermaid
stateDiagram-v2
    [*] --> EDIT_IDLE
    EDIT_IDLE --> DRAGGING_ELEMENT: pointerDownElement
    DRAGGING_ELEMENT --> EDIT_IDLE: pointerUp (commitUndo)
    EDIT_IDLE --> INLINE_TEXT_EDIT: doubleClickTextOrTableCell
    INLINE_TEXT_EDIT --> EDIT_IDLE: blurOrEscape (commitUndo)
    EDIT_IDLE --> PRESENTING: clickPresentMode
    PRESENTING --> PRESENTING: nextOrPrevSlide (triggerTransition & Animations)
    PRESENTING --> EDIT_IDLE: exitFullscreenOrEsc (stopEmbeddedMedia)
    EDIT_IDLE --> EXPORTING: startExport(pptx | pdf | png-zip)
    EXPORTING --> EDIT_IDLE: exportDoneOrCancelled
```

---

## 3. Complete Annotated Directory Tree

```text
src/features/
├── hub/                                          # [EXTENDED] 四模式升級與統一素材保險箱
│   ├── types/
│   │   └── project.types.ts                      # [MODIFY] ProjectKind 擴充為 'photo' | 'video' | 'audio' | 'slides'
│   ├── storage/
│   │   └── studioAssetVault.ts                   # [CREATE] 聚合貼圖庫、修圖成品、影片與配樂之唯讀素材查詢層
│   ├── store/
│   │   └── useHubStore.ts                        # [MODIFY] activeWorkspace 擴充支援 'slides'
│   └── components/
│       ├── StudioHubPage.tsx                     # [MODIFY] 4 張毛玻璃主入口卡片＋「簡報」近期專案篩選
│       └── WorkspaceShell.tsx                    # [MODIFY] 掛載 React.lazy(() => import('../../slides'))
└── slides/
    ├── index.ts                                  # 模組唯一公開匯出（SlidesStudioPage, Types）
    ├── types/
    │   └── slides.types.ts                       # SlideDeck、SlidePage、8 類 SlideElement、Animation、Transition、Export 契約
    ├── constants/
    │   ├── slideConfig.ts                        # 比例尺寸表（16:9/4:3/9:16/1:1）、字體清單、動畫／轉場預設、頁數上限（60 頁）
    │   └── slideTemplates.ts                     # 6 套精選毛玻璃／極簡主題範本 JSON 工廠函式
    ├── engine/
    │   ├── slideGeometry.ts                      # 純函數：邏輯座標換算、多選包圍盒、磁吸對齊線、群組變換、pxToInches
    │   └── chartSvgBuilder.ts                    # 純函數：柱狀／折線／圓餅圖 SVG 路徑與座標計算（無重型圖表庫依賴）
    ├── exporters/
    │   ├── slideRasterizer.ts                    # 離屏高解析 DOM 舞台掛載與 html-to-image PNG 擷取器
    │   ├── pptxExporter.ts                       # JSON AST -> pptxgenjs 原生可編輯投影片匯出器（含 Speaker Notes）
    │   ├── pdfExporter.ts                        # 逐頁高解析光柵化 -> jsPDF 匯出器
    │   └── pngZipExporter.ts                     # 逐頁高解析 PNG -> JSZip 打包匯出器
    ├── store/
    │   └── useSlidesStore.ts                     # Zustand 簡報狀態（頁列、元素、多選、群組、剪貼簿、50 步 Undo/Redo、放映狀態）
    ├── hooks/
    │   ├── useStageTransform.ts                  # 畫布自適應縮放、拖曳／縮放／旋轉手勢與磁吸線狀態
    │   └── useSlidesShortcuts.ts                 # 編輯快捷鍵（Cmd/Ctrl+Z/C/V/D/G、Delete、方向鍵微調，IME 防誤觸）
    ├── components/
    │   ├── SlidesStudioPage.tsx                  # 簡報工作區全螢幕響應式主容器（桌機／平板／行動端）
    │   ├── SlidesTopBar.tsx                      # 頂部毛玻璃欄（返回首頁、標題、比例、Undo/Redo、放映、匯出）
    │   ├── SlideFilmstripPanel.tsx               # 左側／底部投影片縮圖列（新增、複製、刪除、拖曳排序）
    │   ├── StudioAssetDrawer.tsx                 # 左側毛玻璃素材與範本抽屜（範本／文字／形狀／圖表／Studio 貼圖＆影音）
    │   ├── SlideCanvasStage.tsx                  # 中央縮放邏輯舞台、框選器、磁吸參考線與 8 類元素渲染
    │   ├── SlideElementView.tsx                  # 單一元素渲染器（富文字、形狀／毛玻璃卡、圖片貼圖、表格、SVG 圖表、影音）
    │   ├── SlideInspectorPanel.tsx               # 右側毛玻璃屬性面板（樣式、圖層清單、轉場、入場動畫、圖表資料編輯、背景）
    │   ├── SpeakerNotesBar.tsx                   # 底部可收合講者備忘稿輸入區
    │   ├── SlidePresentOverlay.tsx               # 全螢幕簡報放映模式（轉場動畫、雷射指標、鍵盤翻頁與影音播放）
    │   └── SlidesExportModal.tsx                 # 三格式匯出彈窗（PPTX / PDF / PNG-ZIP、進度條、取消與下載）
    └── __tests__/
        ├── slideGeometry.test.ts                 # 邏輯座標、磁吸線、群組縮放與 pxToInches 精準測試
        ├── chartSvgBuilder.test.ts               # 柱狀／折線／圓餅圖純數學幾何計算測試
        ├── pptxExporter.test.ts                  # JSON AST 映射至 pptxgenjs 呼叫契約驗證測試
        └── useSlidesStore.test.ts                # 多頁排序、群組／解散、剪貼簿與 50 步 Undo/Redo 測試
```

---

## 4. Data Models, Schemas & Type Contracts

### 4.1 Unified Slide AST Schema (`src/features/slides/types/slides.types.ts`)

```ts
export type SlideAspectRatio = '16:9' | '4:3' | '9:16' | '1:1';
export type SlideTransitionType = 'none' | 'fade' | 'slide-left' | 'zoom';
export type ElementAnimationType = 'none' | 'fade-in' | 'rise' | 'pop' | 'slide-in';

export interface ElementAnimation {
  type: ElementAnimationType;
  durationMs: number;         // [200, 2000], default 500
  delayMs: number;            // [0, 5000], default 0
  order: number;              // 0-based entrance sequence
}

export interface BaseSlideElement {
  id: string;
  groupId: string | null;     // non-null when grouped
  x: number;                  // logical canvas px
  y: number;
  width: number;
  height: number;
  rotationDeg: number;        // [-180, 180]
  opacity: number;            // [0, 1]
  zIndex: number;
  locked: boolean;
  hidden: boolean;
  animation: ElementAnimation;
}

export interface TextSlideElement extends BaseSlideElement {
  type: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;           // logical px
  fontWeight: 400 | 600 | 700;
  italic: boolean;
  underline: boolean;
  align: 'left' | 'center' | 'right';
  color: string;
  backgroundColor: string | null;
  lineHeight: number;
  shadow: boolean;
}

export interface ShapeSlideElement extends BaseSlideElement {
  type: 'shape';
  shapeKind: 'rect' | 'rounded-rect' | 'circle' | 'glass-card' | 'line' | 'arrow';
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
  borderRadius: number;
  glassBlurPx?: number;       // used when shapeKind === 'glass-card'
}

export interface ImageSlideElement extends BaseSlideElement {
  type: 'image';
  src: string;                // DataURL or OPFS-resolved ObjectURL
  mediaAssetId?: string;      // links to StudioAssetVault
  isSticker: boolean;
  fit: 'contain' | 'cover';
  borderRadius: number;
}

export interface TableSlideElement extends BaseSlideElement {
  type: 'table';
  rows: number;               // 1..12
  cols: number;               // 1..8
  cells: string[][];
  headerRow: boolean;
  headerBgColor: string;
  cellBgColor: string;
  textColor: string;
  borderColor: string;
}

export interface ChartSlideElement extends BaseSlideElement {
  type: 'chart';
  chartKind: 'bar' | 'line' | 'pie';
  title: string;
  labels: string[];
  values: number[];
  colors: string[];
  showLegend: boolean;
}

export interface MediaSlideElement extends BaseSlideElement {
  type: 'video' | 'audio';
  mediaAssetId: string;
  fileName: string;
  autoplayInPresent: boolean;
  loop: boolean;
  muted: boolean;
}

export type SlideElement =
  | TextSlideElement
  | ShapeSlideElement
  | ImageSlideElement
  | TableSlideElement
  | ChartSlideElement
  | MediaSlideElement;

export interface SlideBackground {
  kind: 'solid' | 'gradient' | 'image';
  color?: string;
  gradientCss?: string;
  gradientColors?: [string, string]; // for PPTX fallback mapping
  imageSrc?: string;
}

export interface SlidePage {
  id: string;
  background: SlideBackground;
  elements: SlideElement[];
  transition: SlideTransitionType;
  speakerNotes: string;
}

export interface SlideDeckPayload {
  aspectRatio: SlideAspectRatio;
  slides: SlidePage[];        // 1..60 slides
  watermarkEnabled: boolean;  // optional CA_logo corner watermark
}

export type SlidesExportFormat = 'pptx' | 'pdf' | 'png-zip';

export type SlidesErrorCode =
  | 'SLIDE_LIMIT_EXCEEDED'
  | 'INVALID_ELEMENT_DATA'
  | 'EXPORT_ABORTED'
  | 'PPTX_EXPORT_FAILED'
  | 'RASTERIZE_FAILED'
  | 'ASSET_NOT_FOUND';

export interface SlidesError {
  code: SlidesErrorCode;
  message: string;
  recoverable: boolean;
}
```

### 4.2 Unified Studio Asset Vault Contract (`src/features/hub/storage/studioAssetVault.ts`)

```ts
export type StudioAssetCategory = 'stickers' | 'photos' | 'videos' | 'audio';

export interface StudioAssetItem {
  id: string;
  category: StudioAssetCategory;
  title: string;
  thumbnailUrl: string | null;
  mimeType: string;
  durationMs?: number;
  resolveMediaUrl: () => Promise<string | null>;
}

export interface StudioAssetVault {
  listByCategory(category: StudioAssetCategory): Promise<StudioAssetItem[]>;
}
```

---

## 5. Error Handling & Guardrail Contracts

| Error Code | Trigger Condition | Client Handling |
| --- | --- | --- |
| `SLIDE_LIMIT_EXCEEDED` | 投影片總頁數超過 `60` 頁 | 停用新增頁按鈕並提示單份簡報上限 60 頁以維護瀏覽器順暢 |
| `INVALID_ELEMENT_DATA` | 圖表數值含 `NaN` 或表格行列超限 | 自動 sanitize 為合法預設值並顯示輕量提示 |
| `EXPORT_ABORTED` | 匯出中途點擊取消觸發 `AbortSignal` | 立即中止頁面迴圈、清除離屏 DOM 並恢復按鈕狀態 |
| `PPTX_EXPORT_FAILED` | `pptxgenjs` 寫入失敗或圖片載入異常 | 回報明確頁碼與元素錯誤，提供改匯出 PDF 替代建議 |
| `RASTERIZE_FAILED` | 跨網域圖片汙染或 `html-to-image` 超時 | 針對失敗圖片自動降級佔位並提示使用者 |
| `ASSET_NOT_FOUND` | 跨區參照之 OPFS 影片／配樂已被刪除 | 於投影片顯示「素材已移除」毛玻璃佔位卡，不讓簡報崩潰 |

---

## 6. Core Module & Function Signatures

1. **`src/features/slides/engine/slideGeometry.ts`**
   - `export function getSlideLogicalSize(ratio: SlideAspectRatio): { width: number; height: number }`
   - `export function pxToInches(px: number, slideLogicalWidth: number, slideInchesWidth?: number): number`
   - `export function computeSelectionBounds(elements: SlideElement[]): { x: number; y: number; width: number; height: number } | null`
   - `export function computeSnapGuides(movingBox: Rect, siblings: Rect[], slideSize: { width: number; height: number }, thresholdPx?: number): { snappedX: number; snappedY: number; guides: AlignmentGuide[] }`
   - `export function screenDeltaToLogical(dx: number, dy: number, stageScale: number): { dx: number; dy: number }`

2. **`src/features/slides/engine/chartSvgBuilder.ts`**
   - `export function buildBarChartGeometry(labels: string[], values: number[], width: number, height: number): BarGeometry[]`
   - `export function buildLineChartPath(values: number[], width: number, height: number): { polylinePoints: string; dots: Array<{ cx: number; cy: number }> }`
   - `export function buildPieChartSlices(values: number[], cx: number, cy: number, radius: number): PieSlicePath[]`

3. **`src/features/slides/exporters/pptxExporter.ts`**
   - `export async function exportDeckToPptx(deck: SlideDeckPayload, title: string, onProgress: (pct: number) => void, signal: AbortSignal): Promise<Result<Blob, SlidesError>>`（逐頁映射：文字 -> `slide.addText`、形狀 -> `slide.addShape`、圖片／貼圖 -> `slide.addImage`、表格 -> `slide.addTable`、圖表 -> `slide.addChart`、備忘稿 -> `slide.addNotes`）

4. **`src/features/slides/exporters/pdfExporter.ts` & `pngZipExporter.ts`**
   - `export async function exportDeckToPdf(deck: SlideDeckPayload, title: string, rasterizeSlide: SlideRasterizerFn, onProgress: (pct: number) => void, signal: AbortSignal): Promise<Result<Blob, SlidesError>>`
   - `export async function exportDeckToPngZip(deck: SlideDeckPayload, title: string, rasterizeSlide: SlideRasterizerFn, onProgress: (pct: number) => void, signal: AbortSignal): Promise<Result<Blob, SlidesError>>`

---

## 7. UI Component Hierarchy & Design System Tokens

### 7.1 Workspace View Map（四合一 Studio Hub）

| Workspace State | Mounted Component | Entry Card Label | Recent Projects Filter |
| --- | --- | --- | --- |
| `'hub'` | `StudioHubPage`（2x2 響應式四主入口網格） | — | `全部 / 照片 / 影片 / 音訊 / 簡報` |
| `'photo'` | Existing Photo Studio | 修圖工作室 | `kind: 'photo'` |
| `'video'` | `VideoStudioPage` | 影片剪輯 | `kind: 'video'` |
| `'audio'` | `AudioStudioPage` | 音樂剪輯 | `kind: 'audio'` |
| `'slides'` | `SlidesStudioPage`（`React.lazy`） | 簡報設計 | `kind: 'slides'` |

### 7.2 Responsive Glassmorphism Layout
- **Desktop (`>= 1024px`)**：頂部毛玻璃控制列 ＋ 左側（`64px` 類別切換列 ＋ 可收合 `260px` 素材／範本抽屜） ＋ 中央（自適應縮放畫布舞台 ＋ 底部可收合講者備忘稿與水平投影片縮圖列） ＋ 右側 `280px` 屬性與圖層面板。
- **Tablet / Mobile (`< 1024px`)**：中央預覽畫布最大化 ＋ 底部投影片頁碼列 ＋ 毛玻璃彈出抽屜切換「新增素材／編輯樣式／圖層／放映」，確保手機端亦可順暢微調與全螢幕放映。

---

## 8. Environment Variables, Configuration & Security

| NAME | Required | Scope | Example/Format | Purpose |
| --- | --- | --- | --- | --- |
| *(None)* | No | Client-only | — | 簡報編輯與 PPTX／PDF／PNG-ZIP 匯出 100% 純前端運行，無新增環境變數 |

- **Security & Privacy**：所有投影片文字、表格儲存格與備忘稿皆透過 React 純文字渲染（禁止 `dangerouslySetInnerHTML`），杜絕 XSS；所有影音與簡報資料僅留存本機 OPFS／IndexedDB。
- **Performance Budgets**：
  - 單頁含 30 個元素拖曳與磁吸計算：單幀 `<= 16.6 ms`（60fps）。
  - 10 頁簡報匯出可編輯 `.pptx`：`< 3 秒`；匯出 10 頁高清 PDF／PNG-ZIP：`< 8 秒` 並全程顯示進度與可取消。
