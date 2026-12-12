# CA Studio — Studio Hub & Video Editor Architecture (`ARCHITECTURE.md`)

## 1. Executive Scope & Architectural Goals

### In Scope（本次交付範圍）
- **Studio Hub 獨立毛玻璃入口首頁**：展示 CA Studio 品牌標誌、「修圖工作室」與「影片剪輯」兩大主入口卡片，以及由本地 IndexedDB + OPFS 驅動的「近期專案區」（自動儲存修圖與剪片草稿、縮圖預覽、一鍵續編與刪除）。
- **影片剪輯第一版工作台（MVP）**：
  - 主影片軌：多段影片匯入拼接、修剪（Trim）、分割（Split）、刪除、左右拖曳排序、變速（`0.25x`–`4.0x`）、片段獨立音量與靜音。
  - 背景音樂軌（BGM）：支援使用者本地匯入 `MP3 / WAV / M4A` 音訊檔、設定起訖與音量並與原音即時混音，同時預留內建無版權音樂清單介面。
  - 時間軸覆蓋層：複用 CA Studio 文字樣式與貼圖庫（含去背貼圖），於時間軸上設定顯示起訖時間、畫布位置、縮放與旋轉。
  - 色彩與濾鏡複用：即時複用 CA Studio 15 項 WebGL2 調色引擎與風格濾鏡套用於影片預覽與匯出。
  - 畫布比例與匯出：支援 `9:16`、`16:9`、`4:5`、`1:1` 畫布比例與 `720p / 1080p`、`30fps / 60fps` 輸出；右下角自動疊加 `CA_logo` 品牌微浮水印（資料模型預留開關）。
- **純前端硬體加速匯出引擎**：WebCodecs（H.264 + AAC）搭配 `mp4-muxer` 輸出標準 `.mp4`，免 COOP/COEP 標頭；不支援環境自動降級至 `MediaRecorder`。
- **中長片寬鬆護欄**：支援單專案總時長上限 `10 分鐘（600,000 ms）`、單檔上限 `500 MB`，採 OPFS 儲存媒體與背壓串流編碼保護行動端記憶體。
- **未來擴充預留**：時間軸 Schema 預留 `pipTracks`、`transitionOut` 與 `keyframes` 選填欄位。

### Explicit Non-Goals（明確排除）
- 不實作畫中畫（PIP）多影片軌編輯 UI、片段轉場動畫渲染與關鍵影格曲線編輯器（僅預留資料契約）。
- 不導入 `FFmpeg.wasm` 或任何後端雲端影片轉碼伺服器。
- 不實作雲端帳號影片專案同步（受限於 500MB 大檔流量與儲存成本，本期僅存於本地 OPFS／IndexedDB）。
- 不實作自動語音辨識字幕（ASR）或音訊去人聲 AI 模型。

### Key Architectural Decisions (ADR Summary)

| Decision ID | Topic | Chosen Approach | Alternatives Rejected | Rationale |
| --- | --- | --- | --- | --- |
| `ADR-001` | 瀏覽器端匯出引擎 | 原生 WebCodecs (`VideoEncoder`/`AudioEncoder`) + `mp4-muxer` + `MediaRecorder` 自動降級 | `FFmpeg.wasm` / 雲端轉碼 API | 零 30MB WASM 下載、免 COOP/COEP 標頭、硬體編碼速度遠勝軟體 WASM，且完美支援 GitHub Pages／Cloudflare Pages |
| `ADR-002` | 500MB 大檔本地儲存 | 優先使用 OPFS（Origin Private File System）存原始媒體檔，IndexedDB 僅存輕量專案 JSON 與縮圖；OPFS 不可用時降級 IndexedDB Blob | 全部 Base64 存入 LocalStorage 或純記憶體保存 | 避免 500MB 檔案塞爆瀏覽器堆疊記憶體，重整頁面後仍可於 Studio Hub 續編草稿 |
| `ADR-003` | 匯出串流與背壓控管 | 支援 `showSaveFilePicker` 時採 `mp4-muxer` `FileSystemWritableFileStreamTarget` 串流寫盤，否則採 `ArrayBufferTarget`；編碼迴圈嚴格限制 `encodeQueueSize <= 5` | 一次把全片影格送入編碼器 | 10 分鐘 1080p 影片若無背壓與串流寫出極易觸發分頁 OOM 崩潰 |
| `ADR-004` | 主畫面與工作區解耦 | 新增 `WorkspaceShell` 統一管理 `'hub' | 'photo' | 'video'` 視圖與共用草稿庫，不破壞既有修圖元件內部實作 | 將剪片硬塞入現有修圖元件內 | 兩種創作心智模型截然不同，清晰隔離可降低回歸風險並提升首頁載入速度 |
| `ADR-005` | 調色與浮水印合成管線 | 影片單幀依序經過 `VideoFrame -> WebGL2 15-Param Adjustment & Style Filter -> 2D Overlays (Text/Stickers) -> Bottom-Right CA_logo Watermark` | 分開渲染或僅於匯出時才套調色 | 確保所見即所得（WYSIWYG），預覽與匯出畫質與品牌浮水印位置完全一致 |

---

## 2. System Context & Architecture Diagrams

### 2.1 System Topology Diagram

```mermaid
flowchart TD
    Shell["WorkspaceShell (Route: hub / photo / video)"]
    Shell --> Hub["StudioHubPage (Glassmorphism Entry)"]
    Shell --> PhotoWS["Existing CA Studio Photo Workspace"]
    Shell --> VideoWS["VideoStudioPage (Timeline + Preview)"]

    Hub <--> ProjRepo["ProjectRepository (IndexedDB Metadata)"]
    PhotoWS <--> ProjRepo
    VideoWS <--> ProjRepo

    VideoWS --> VideoStore["useVideoStore (Zustand + Undo/Redo)"]
    VideoStore --> MediaStore["MediaStorage (OPFS Primary / IDB Fallback)"]
    VideoStore --> Playback["VideoPlaybackEngine (rAF Compositor + WebAudio)"]
    VideoStore --> ExportEng["VideoExportEngine (WebCodecs + mp4-muxer / MediaRecorder)"]

    Playback --> SharedAdj["Shared WebGL2 Adjustment & Filter Pipeline"]
    ExportEng --> SharedAdj
    Playback --> PreviewCanvas["Preview Canvas (9:16 / 16:9 / 4:5 / 1:1)"]
    ExportEng --> OutputFile["Exported MP4 / WebM Download"]
```

### 2.2 Core Critical-Path Sequence Diagram (Import -> Edit -> WebCodecs Export)

```mermaid
sequenceDiagram
    participant U as User
    participant UI as VideoStudioPage
    participant Store as useVideoStore
    participant OPFS as MediaStorage (OPFS)
    participant Play as VideoPlaybackEngine
    participant Exp as VideoExportEngine
    participant Enc as WebCodecs + mp4-muxer

    U->>UI: 匯入多段影片與本地 BGM 音訊
    UI->>OPFS: saveMediaFile(file) (檢查 <= 500MB)
    alt 檔案超限或編碼不支援
        OPFS-->>UI: Error(FILE_TOO_LARGE / UNSUPPORTED_CODEC)
    else 驗證通過
        OPFS-->>Store: mediaAssetId + metadata(durationMs, w, h)
        Store->>Store: validateTimelineLimits(總長 <= 10 分鐘)
        Store->>Play: syncTimeline(clips, audioClips, overlays, adjustments)
    end

    U->>UI: 執行 Trim / Split / 變速 / 加字與貼圖 / 調色
    UI->>Store: dispatchEditAction() (寫入 Undo Stack & Debounce Auto-Save)
    Store->>Play: renderFrameAt(currentTimeMs)

    U->>UI: 點擊「匯出 MP4」（1080p / 30fps）
    UI->>Exp: exportProject(projectState, options, abortSignal)
    alt 瀏覽器支援 WebCodecs VideoEncoder
        Exp->>Enc: initMuxer(H.264 + AAC) & OfflineAudioContext mix
        loop 逐幀步進 t = 0..totalDurationMs (dt = 1000/fps)
            Exp->>Exp: 等待 encodeQueueSize <= 5 (Backpressure)
            Exp->>Play: compositeFrameOffscreen(t) (含調色/貼圖/浮水印)
            Exp->>Enc: encode(new VideoFrame(canvas, timestamp)) -> frame.close()
            Exp-->>UI: onProgress(percent)
        end
        Enc-->>UI: 完成並觸發 MP4 下載 / 串流寫盤
    else 不支援 WebCodecs
        Exp->>Exp: 自動降級 MediaRecorder 即時錄製合成畫布與音訊軌
        Exp-->>UI: 完成並下載相容格式影片
    end
```

### 2.3 Video Export State Machine Diagram

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> VALIDATING: startExport(options)
    VALIDATING --> IDLE: validationFailed (showToast)
    VALIDATING --> PREPARING_AUDIO: valid (<= 10min)
    PREPARING_AUDIO --> ENCODING_WEBCODECS: webCodecsSupported
    PREPARING_AUDIO --> RECORDING_FALLBACK: webCodecsUnavailable
    ENCODING_WEBCODECS --> FINALIZING_MUXER: allFramesEncoded
    RECORDING_FALLBACK --> COMPLETED: recorderStopped
    FINALIZING_MUXER --> COMPLETED: fileReady
    ENCODING_WEBCODECS --> CANCELLED: abortSignalTriggered
    RECORDING_FALLBACK --> CANCELLED: abortSignalTriggered
    ENCODING_WEBCODECS --> FAILED: encoderError
    COMPLETED --> IDLE: closeModal
    CANCELLED --> IDLE: resourcesReleased
    FAILED --> IDLE: resourcesReleased
```

---

## 3. Complete Annotated Directory Tree

```text
src/features/
├── hub/
│   ├── index.ts                                  # Hub 公開匯出（WorkspaceShell, ProjectRepository, useHubStore）
│   ├── types/
│   │   └── project.types.ts                      # 跨模式專案草稿元資料與序列化契約（Photo / Video）
│   ├── storage/
│   │   └── projectRepository.ts                  # IndexedDB 專案草稿 CRUD、縮圖生成與空間清理
│   ├── store/
│   │   └── useHubStore.ts                        # 全域工作區路由狀態、近期專案列表與自動存檔狀態
│   ├── components/
│   │   ├── WorkspaceShell.tsx                    # 頂層視圖切換器（Hub / Photo Studio / Video Studio）
│   │   ├── StudioHubPage.tsx                     # 毛玻璃入口首頁（Logo、雙主入口卡片、近期專案網格）
│   │   └── RecentProjectCard.tsx                 # 專案卡片（類型標籤、時長／日期、續編與刪除確認）
│   └── __tests__/
│       └── projectRepository.test.ts             # IndexedDB 專案草稿儲存、排序與刪除單元測試
└── video/
    ├── index.ts                                  # Video 模組唯一公開匯出（VideoStudioPage, Types）
    ├── types/
    │   └── video.types.ts                        # Clip、BGM、Overlay、Export、Error 與預留多軌／關鍵影格型別
    ├── constants/
    │   └── videoConfig.ts                        # 10 分鐘／500MB 護欄、比例解析度對照表、變速預設與內建 BGM 介面
    ├── engine/
    │   ├── timelineMath.ts                       # 純函數時間軸運算（拼接偏移、Split、Trim、排序、總長與上限驗證）
    │   ├── mediaStorage.ts                       # OPFS 主儲存＋IndexedDB 降級媒體管理、元資料解析與縮圖條抽取
    │   ├── videoPlaybackEngine.ts                # 多片段同步播放器、Web Audio 混音與 WebGL2／Canvas 2D 畫面合成器
    │   └── videoExportEngine.ts                  # WebCodecs + mp4-muxer 硬體編碼匯出器＋MediaRecorder 自動降級
    ├── store/
    │   └── useVideoStore.ts                      # Zustand 剪輯狀態（時間軸、播放頭、Undo/Redo、選取狀態、自動存檔）
    ├── hooks/
    │   ├── useVideoPlayback.ts                   # 橋接 VideoPlaybackEngine 與 React 生命週期及鍵盤空白鍵播放
    │   └── useTimelineDrag.ts                    # 時間軸播放頭拖曳、片段頭尾 Trim 與片段排序手勢控制
    ├── components/
    │   ├── VideoStudioPage.tsx                   # 影片剪輯全螢幕響應式主容器（桌機／手機自適應）
    │   ├── VideoTopBar.tsx                       # 頂部毛玻璃欄（返回首頁、比例切換、Undo/Redo、匯出）
    │   ├── VideoPreviewStage.tsx                 # 中央預覽畫布、播放控制列與覆蓋物拖曳互動層
    │   ├── VideoTimeline.tsx                     # 時間軸尺規、播放頭、主影片軌、BGM 音軌與文字／貼圖覆蓋軌
    │   ├── VideoToolDock.tsx                     # 底部／側邊毛玻璃工具列（匯入、分割、變速、音量、配樂、字貼、調色）
    │   └── VideoExportModal.tsx                  # 匯出設定彈窗（720p/1080p、30/60fps、浮水印、進度條、取消與下載）
    └── __tests__/
        ├── timelineMath.test.ts                  # Trim、Split、變速後時長、排序與 10 分鐘上限單元測試
        ├── useVideoStore.test.ts                 # 剪輯狀態機與 Undo/Redo 單元測試
        └── videoExportEngine.test.ts             # 匯出驗證、背壓與降級分支單元測試
```

---

## 4. Data Models, Schemas & Type Contracts

### 4.1 IndexedDB & OPFS Storage Schemas

- **IndexedDB Database**: `ca_studio_projects_db` (version `1`)
  - Object Store `projects` (`keyPath: 'id'`, index `by_updatedAt` on `updatedAt`)：儲存 `StudioProjectRecord`。
  - Object Store `media_blobs_fallback` (`keyPath: 'assetId'`, index `by_projectId` on `projectId`)：僅於瀏覽器不支援 OPFS 時使用。
- **OPFS Directory Layout**:
  - `ca_studio_media/<projectId>/<assetId>.bin`：以串流方式保存使用者匯入的原始影片與音訊檔案，刪除專案時遞迴清除整個 `<projectId>/` 資料夾釋放磁碟配額。

### 4.2 Domain TypeScript Interfaces (`project.types.ts` & `video.types.ts`)

```ts
export type ProjectKind = 'photo' | 'video';

export interface StudioProjectMeta {
  id: string;                 // crypto.randomUUID()
  kind: ProjectKind;
  title: string;              // 1..48 chars
  thumbnailDataUrl: string | null; // <= 320px JPEG data URL for fast Hub grid
  durationMs: number | null;  // non-null for video projects
  aspectRatio: AspectRatioId;
  createdAt: number;
  updatedAt: number;
  schemaVersion: 1;
}

export interface StudioProjectRecord extends StudioProjectMeta {
  payload: unknown;           // PhotoProjectSnapshot | VideoProjectPayload (validated on load)
}

export type AspectRatioId = '9:16' | '16:9' | '4:5' | '1:1';
export type ExportResolution = '720p' | '1080p';
export type ExportFps = 30 | 60;

// Reserved extension hooks for Phase B/C (Multi-track PIP, Transitions, Keyframes)
export interface TransitionSpec {
  type: 'none' | 'crossfade' | 'slide-left' | 'slide-right';
  durationMs: number;
}

export interface KeyframePoint {
  timeOffsetMs: number;
  value: number;
  easing: 'linear' | 'ease-in-out';
}

export interface KeyframeTrack {
  property: 'x' | 'y' | 'scale' | 'rotation' | 'opacity' | 'speed';
  points: KeyframePoint[];
}

export interface VideoClip {
  id: string;
  mediaAssetId: string;
  fileName: string;
  sourceWidth: number;
  sourceHeight: number;
  sourceDurationMs: number;
  trimStartMs: number;        // >= 0, < trimEndMs
  trimEndMs: number;          // <= sourceDurationMs
  timelineStartMs: number;    // derived sequentially via recalculateClipOffsets()
  speed: number;              // [0.25, 4.0], default 1.0
  volume: number;             // [0, 2.0], default 1.0
  muted: boolean;
  thumbnails: string[];       // lightweight preview data URLs
  transitionOut?: TransitionSpec; // reserved
  keyframes?: KeyframeTrack[];    // reserved
}

export interface AudioTrackClip {
  id: string;
  mediaAssetId: string;       // OPFS assetId or builtin track ID
  title: string;
  sourceType: 'local' | 'builtin';
  sourceDurationMs: number;
  trimStartMs: number;
  trimEndMs: number;
  timelineStartMs: number;
  volume: number;             // [0, 2.0], default 0.7
  muted: boolean;
  fadeInMs?: number;          // reserved
  fadeOutMs?: number;         // reserved
}

export interface TimelineOverlayItem {
  id: string;
  kind: 'text' | 'sticker';
  startMs: number;
  endMs: number;              // > startMs
  x: number;                  // normalized [0, 1] canvas coordinates
  y: number;                  // normalized [0, 1]
  scale: number;              // [0.1, 5.0]
  rotationDeg: number;
  opacity: number;            // [0, 1]
  payload:
    | { type: 'text'; text: string; fontFamily: string; fontSize: number; color: string; bgColor: string | null }
    | { type: 'sticker'; imageUrl: string; label?: string };
  keyframes?: KeyframeTrack[]; // reserved
}

export interface PipClipReserved {
  id: string;
  mediaAssetId: string;
  startMs: number;
  endMs: number;
  x: number;
  y: number;
  scale: number;
}

export interface VideoProjectPayload {
  aspectRatio: AspectRatioId;
  clips: VideoClip[];
  audioClips: AudioTrackClip[];
  overlays: TimelineOverlayItem[];
  pipTracks?: PipClipReserved[]; // reserved for future multi-track upgrade
  adjustments: AdjustmentParams; // reused from src/features/adjustment
  styleFilterId: string | null;
  watermarkEnabled: boolean;     // default true (CA_logo bottom-right)
}

export type VideoErrorCode =
  | 'FILE_TOO_LARGE'
  | 'DURATION_EXCEEDED'
  | 'UNSUPPORTED_CODEC'
  | 'WEBCODECS_UNAVAILABLE'
  | 'EXPORT_ABORTED'
  | 'OPFS_QUOTA_EXCEEDED'
  | 'MEDIA_DECODE_FAILED'
  | 'STORAGE_FAILED';

export interface VideoError {
  code: VideoErrorCode;
  message: string;
  recoverable: boolean;
}
```

### 4.3 Client State Stores

- **`useHubStore`**: `{ activeWorkspace: 'hub' | 'photo' | 'video'; activeProjectId: string | null; recentProjects: StudioProjectMeta[]; isLoadingProjects: boolean; autoSaveStatus: 'idle' | 'saving' | 'saved' | 'error'; }`
- **`useVideoStore`**: `{ projectId: string; title: string; payload: VideoProjectPayload; currentTimeMs: number; totalDurationMs: number; isPlaying: boolean; timelineZoomPxPerSec: number; selectedItem: { kind: 'clip' | 'audio' | 'overlay'; id: string } | null; undoStack: VideoProjectPayload[]; redoStack: VideoProjectPayload[]; exportState: { status: 'idle' | 'running' | 'done' | 'error' | 'cancelled'; progress: number; backend: 'webcodecs' | 'mediarecorder'; error: VideoError | null }; }`

---

## 5. Internal Service, Adapter & Event Contracts

### 5.1 Built-in BGM Catalog Contract (`videoConfig.ts`)

預留無版權內建音樂清單介面，第一版可先提供空陣列或輕量靜態音訊 URL 陣列，未來無痛接軌 R2 音訊資產：

```ts
export interface BuiltinBgmItem {
  id: string;
  title: string;
  moodTag: string;
  durationMs: number;
  audioUrl: string;
}
```

### 5.2 Export Options & Output Contract (`videoExportEngine.ts`)

```ts
export interface VideoExportOptions {
  resolution: ExportResolution;  // '720p' | '1080p'
  fps: ExportFps;                // 30 | 60
  videoBitrateBps?: number;      // default: 720p -> 4_500_000, 1080p -> 8_000_000
  audioBitrateBps?: number;      // default: 128_000
  watermarkEnabled: boolean;
  onProgress: (percent: number, stage: 'audio' | 'video' | 'muxing') => void;
  signal: AbortSignal;
}

export interface VideoExportResult {
  blob: Blob | null;             // null when streamed directly via FileSystemWritableFileStream
  mimeType: 'video/mp4' | 'video/webm';
  fileName: string;
  backendUsed: 'webcodecs' | 'mediarecorder';
  elapsedMs: number;
}
```

### 5.3 Error Handling Contract Table

| Error Code | Trigger Condition | Client Handling |
| --- | --- | --- |
| `FILE_TOO_LARGE` | 匯入單一影片或音訊檔 `> 500 MB` | 阻擋匯入並顯示毛玻璃 Toast：「檔案超過 500MB 上限，請壓縮後再試」 |
| `DURATION_EXCEEDED` | 新增或調慢片段後總時長 `> 600,000 ms`（10 分鐘） | 阻擋該次操作並提示目前剩餘可用秒數 |
| `UNSUPPORTED_CODEC` | 瀏覽器無法解碼該媒體容器或編碼 | 提示不支援格式並建議轉為 H.264 MP4／MP3 |
| `WEBCODECS_UNAVAILABLE` | `typeof VideoEncoder === 'undefined'` 或硬體編碼初始化失敗 | 自動無縫切換 `MediaRecorder` 備援並於匯出視窗標註「相容匯出模式」 |
| `EXPORT_ABORTED` | 使用者點擊取消觸發 `AbortSignal` | 立即關閉所有 `VideoFrame` 與 Encoder，恢復按鈕狀態不殘留垃圾檔案 |
| `OPFS_QUOTA_EXCEEDED` | 瀏覽器本地儲存空間不足 | 提示使用者前往 Studio Hub 清理舊專案草稿 |

---

## 6. Core Module & Function Signatures

1. **`src/features/video/engine/timelineMath.ts`**
   - `export function getClipEffectiveDurationMs(clip: Pick<VideoClip, 'trimStartMs' | 'trimEndMs' | 'speed'>): number`（`Math.max(100, Math.round((trimEndMs - trimStartMs) / speed))`）
   - `export function recalculateClipOffsets(clips: VideoClip[]): VideoClip[]`（線性重算所有 `timelineStartMs`，保證無縫拼接）
   - `export function computeTotalDurationMs(clips: VideoClip[]): number`
   - `export function splitClipAtTime(clips: VideoClip[], clipId: string, playheadMs: number): Result<VideoClip[], VideoError>`（將單一片段依播放頭精準分割為兩段並保留各自 `trimStartMs/trimEndMs` 與速度）
   - `export function trimClip(clips: VideoClip[], clipId: string, nextTrimStartMs: number, nextTrimEndMs: number): Result<VideoClip[], VideoError>`（保證最小有效長度 `>= 200ms`）
   - `export function reorderClips(clips: VideoClip[], fromIndex: number, toIndex: number): VideoClip[]`
   - `export function getActiveClipAtTime(clips: VideoClip[], timeMs: number): { clip: VideoClip; sourceTimeMs: number } | null`
   - `export function getActiveOverlaysAtTime(overlays: TimelineOverlayItem[], timeMs: number): TimelineOverlayItem[]`

2. **`src/features/video/engine/mediaStorage.ts`**
   - `export interface MediaStorageService`
     - `saveMediaFile(projectId: string, file: File): Promise<Result<{ assetId: string; sizeBytes: number }, VideoError>>`
     - `getMediaObjectUrl(projectId: string, assetId: string): Promise<Result<string, VideoError>>`
     - `readMediaFile(projectId: string, assetId: string): Promise<Result<File, VideoError>>`
     - `deleteProjectMedia(projectId: string): Promise<void>`
     - `extractVideoMetadata(objectUrl: string): Promise<Result<{ width: number; height: number; durationMs: number }, VideoError>>`
     - `extractThumbnailsStrip(objectUrl: string, durationMs: number, count: number): Promise<string[]>`

3. **`src/features/video/engine/videoPlaybackEngine.ts`**
   - `export class VideoPlaybackEngine`
     - `mount(previewCanvas: HTMLCanvasElement, watermarkLogoSrc: string): void`
     - `syncProject(projectId: string, payload: VideoProjectPayload): Promise<void>`
     - `seekTo(timeMs: number): Promise<void>`
     - `play(onTick: (timeMs: number) => void, onEnded: () => void): void`
     - `pause(): void`
     - `compositeFrameAt(targetCanvas: HTMLCanvasElement, timeMs: number, payload: VideoProjectPayload): Promise<void>`（預覽與匯出共用合成核心：依序渲染影片幀 → 15 項 WebGL2 調色與風格濾鏡 → 文字與貼圖覆蓋 → 右下角 `CA_logo` 微浮水印）
     - `dispose(): void`

4. **`src/features/video/engine/videoExportEngine.ts`**
   - `export class VideoExportEngine`
     - `static isWebCodecsSupported(): boolean`
     - `exportProject(projectId: string, payload: VideoProjectPayload, options: VideoExportOptions): Promise<Result<VideoExportResult, VideoError>>`

---

## 7. UI Component Hierarchy & Design System Tokens

### 7.1 Workspace View Map

| Workspace State | Mounted Component | Back Navigation | Auto-Save Target |
| --- | --- | --- | --- |
| `'hub'` | `StudioHubPage` | — | 顯示 `ProjectRepository` 近期列表 |
| `'photo'` | Existing CA Studio Photo Editor | 頂部返回 Hub 按鈕（觸發保存草稿） | `ProjectRepository` (`kind: 'photo'`) |
| `'video'` | `VideoStudioPage` | 頂部返回 Hub 按鈕（觸發保存草稿） | `ProjectRepository` (`kind: 'video'`) |

### 7.2 Glassmorphism Design Tokens & Responsive Layout
- 沿用 CA Studio 深色畫布（`bg-neutral-950`）與毛玻璃面板（`bg-white/10 backdrop-blur-xl border border-white/15`）。
- **Studio Hub 首頁**：
  - Desktop (`>= 768px`)：居中雙欄毛玻璃主卡片（「修圖工作室」＋「影片剪輯」），下方 3–4 欄近期專案卡片網格。
  - Mobile (`< 768px`)：垂直雙卡片＋2 欄近期專案網格，觸控目標均 `>= 44px`。
- **Video Studio 工作台**：
  - Desktop (`>= 1024px`)：頂部控制列 ＋ 中段（左預覽畫布、右毛玻璃屬性面板） ＋ 底部多軌時間軸（佔 32% 高度）。
  - Mobile (`< 1024px`)：頂部控制列 ＋ 上半預覽畫布 ＋ 中段觸控時間軸 ＋ 底部水平捲動毛玻璃工具列。
- **UI States**：空專案顯示拖放匯入引導區；大於 100MB 匯出於行動端顯示溫和提醒「長片匯出期間請勿切換或關閉分頁」；匯出中提供即時進度百分比與「取消匯出」按鈕。

---

## 8. Environment Variables, Configuration & Security

| NAME | Required | Scope | Example/Format | Purpose |
| --- | --- | --- | --- | --- |
| *(None)* | No | Client-only | — | Studio Hub 與影片剪輯 100% 純前端本機運算與 OPFS／IndexedDB 儲存，無新增環境變數 |

- **Security & Privacy**：所有影片與音訊檔案均留存於使用者裝置本地 OPFS，不經任何外部伺服器上傳；專案標題與文字覆蓋均以純文字或 Canvas `fillText` 渲染（杜絕 XSS）。
- **Performance Budgets**：
  - Studio Hub 首頁互動就緒時間：`< 300 ms`（近期專案縮圖採 `<= 320px` 壓縮 JPEG）。
  - 影片剪輯預覽幀率：30fps 穩定播放不掉音畫同步；時間軸拖曳尋幀延遲 `< 120 ms`。
  - WebCodecs 匯出記憶體峰值：編碼佇列嚴格上限 `5` 幀，逐幀 `frame.close()`，避免 10 分鐘 1080p 影片匯出時記憶體線性膨脹。
