# CA Studio — Audio Studio Architecture (`ARCHITECTURE.md`)

## 1. Executive Scope & Architectural Goals

### In Scope（本次交付範圍）
- **Studio Hub 升級為三模式首頁**：於既有毛玻璃入口首頁並列呈現「修圖工作室」、「影片剪輯」與「**音樂剪輯**」三大主入口卡片，近期專案區新增「音訊」篩選分類與音訊草稿續編／刪除。
- **多軌混音與波形剪輯工作台（Audio Studio MVP）**：
  - 最多 **12 條獨立音軌**，單專案總長上限 **30 分鐘（1,800,000 ms）**、單檔上限 **200 MB**。
  - 支援匯入 `MP3 / WAV / M4A / OGG / FLAC`，以及從 **`MP4 / MOV` 影片檔直接抽取音軌**。
  - 虛擬化高解析度波形顯示與時間軸縮放（Zoom）、修剪（Trim）、分割（Split）、拖曳對齊時間位置與跨軌移動。
  - 每軌獨立控制：音量（Volume `0–200%`）、靜音（Mute）、獨奏（Solo）、左右聲道（Pan `-1..+1`）、3 段 EQ（Low 120Hz / Mid 1kHz / High 8kHz，`±12 dB`）。
  - 每個音訊片段支援：淡入／淡出（Fade In / Fade Out）、變速（`0.5x–2.0x`）與一鍵音量標準化（Peak Normalize 至 `-1 dBFS`）。
  - 獨立 Undo / Redo（上限 50 步）、即時分貝表（Master VU Meter）與自動草稿保存。
- **純前端雙格式匯出 ＋ 跨工作區配樂直通車**：
  - 無損 **WAV（16-bit 44.1kHz Stereo PCM）**（零外部依賴）。
  - 通用 **MP3（128 / 192 / 320 kbps）**（`@breezystack/lamejs` 執行於獨立 Web Worker，免 COOP/COEP，支援即時進度與取消）。
  - **「一鍵存為 CA Studio 影片配樂」**：將混音成品直接寫入共用 OPFS／IndexedDB 配樂庫，使影片剪輯工作區可立即取用。
- **行動端長篇效能保護**：偵測行動裝置且總時長 `> 10 分鐘（600,000 ms）` 或解碼快取超過 `250 MB` 時，顯示非阻斷式效能警訊並自動啟用精簡波形密度。

### Explicit Non-Goals（明確排除）
- 不包含瀏覽器麥克風錄音、殘響（Reverb）／延遲（Delay）效果器、BPM 節拍格線與 AI 人聲／伴奏分離（留待後續擴充）。
- 不導入 `FFmpeg.wasm` 或任何後端雲端音訊轉檔 API。
- 不實作 MIDI 編曲鋼琴捲簾或 VST 插件。

### Key Architectural Decisions (ADR Summary)

| Decision ID | Topic | Chosen Approach | Alternatives Rejected | Rationale |
| --- | --- | --- | --- | --- |
| `ADR-001` | 預覽與匯出 DSP 一致性 | 單一純模組 `buildTrackAudioGraph()` 同時驅動 `AudioContext` 與 `OfflineAudioContext` | 預覽用 Web Audio、匯出改寫另一套 JS 混音器 | 100% 保證 EQ、Pan、Fade、音量標準化與軟限幅器在即時播放與匯出成品完全一致 |
| `ADR-002` | 30 分鐘 12 軌記憶體控管 | 原始檔存 OPFS；`AudioBufferCache` 依 `mediaAssetId` 參考計數共用；波形採離線計算之輕量 `Float32Array` Peaks 並虛擬化繪製 | 每次 Split 複製 AudioBuffer 或全段波形繪製於巨型 Canvas | 避免行動端分頁 OOM 崩潰，同時維持 60fps 縮放與捲動流暢度 |
| `ADR-003` | 純前端 MP3 編碼架構 | `@breezystack/lamejs` 執行於獨立 Vite Web Worker，以 Transferable 分塊傳入 Int16 PCM | 主執行緒同步編碼 / `FFmpeg.wasm` | 零 COOP/COEP 部署限制、體積小於 200KB，且背景分塊編碼支援進度條與即時取消 |
| `ADR-004` | 影片抽音機制 | 直接透過 `AudioContext.decodeAudioData(await file.arrayBuffer())` 解碼 MP4/MOV 音軌，不支援容器回報明確錯誤 | 引入 FFmpeg 解封裝影片 | 現代 Chrome/Safari/Edge 原生硬體解碼 MP4/M4A 音軌速度極快且零額外套件負擔 |
| `ADR-005` | 跨工作區配樂直通車 | 建立共用 `sharedBgmRepository`（IndexedDB `shared_bgm` store + OPFS `ca_studio_media/shared_bgm/`） | 讓使用者手動下載再重新上傳進影片編輯器 | 一鍵打通「音樂剪輯 → 影片配樂」閉環體驗，且保持 Video 與 Audio 兩模組零直接耦合 |

---

## 2. System Context & Architecture Diagrams

### 2.1 System Topology Diagram

```mermaid
flowchart TD
    Shell["WorkspaceShell (hub / photo / video / audio)"]
    Shell --> Hub["StudioHubPage (3 Hero Cards + Recent Projects)"]
    Shell --> PhotoWS["Photo Studio Workspace"]
    Shell --> VideoWS["Video Studio Workspace"]
    Shell --> AudioWS["AudioStudioPage (Lazy Loaded)"]

    Hub <--> ProjRepo["ProjectRepository (IndexedDB)"]
    AudioWS <--> ProjRepo
    AudioWS --> AudioStore["useAudioStore (Zustand + 50-Step Undo/Redo)"]
    AudioStore --> MediaPool["AudioMediaPool (OPFS + Ref-Counted AudioBufferCache + Peaks)"]
    AudioStore --> Playback["AudioPlaybackEngine (Web Audio Context + VU Meter)"]
    AudioStore --> Exporter["AudioExportEngine (OfflineAudioContext)"]

    Playback --> Graph["Shared DSP Graph (Speed / Fade / Normalize / 3-Band EQ / Pan / Limiter)"]
    Exporter --> Graph
    Exporter --> WavEnc["WavEncoder (16-bit PCM)"]
    Exporter --> Mp3Worker["mp3Encoder.worker.ts (@breezystack/lamejs)"]
    Exporter --> SharedBgm["SharedBgmRepository (OPFS + IDB)"]
    SharedBgm --> VideoWS
```

### 2.2 Core Critical-Path Sequence Diagram (Import / Video-Extract -> Multi-Track Mix -> MP3/BGM Export)

```mermaid
sequenceDiagram
    participant U as User
    participant UI as AudioStudioPage
    participant Store as useAudioStore
    participant Pool as AudioMediaPool
    participant DSP as AudioPlaybackEngine
    participant Exp as AudioExportEngine
    participant W as mp3Encoder.worker.ts
    participant BGM as SharedBgmRepository

    U->>UI: 匯入音檔或 MP4/MOV 影片檔
    UI->>Pool: ingestAudioOrVideoFile(projectId, file) (<= 200MB)
    alt 檔案超過 200MB 或容器無法解碼
        Pool-->>UI: Error(FILE_TOO_LARGE / AUDIO_DECODE_FAILED)
    else 解碼成功
        Pool->>Pool: 存原始檔至 OPFS + decodeAudioData + 計算 Peaks 與 PeakGain
        Pool-->>Store: mediaAssetId + durationMs + peaks + peakAmplitude
        Store->>Store: validateAudioLimits(<= 12 軌, <= 30 分鐘)
    end

    U->>UI: 執行 Trim / Split / Fade / 變速 / 3-Band EQ / Normalize
    UI->>Store: dispatchEdit() (寫入 Undo Stack & Debounce Auto-Save)
    Store->>DSP: syncGraph(tracks, clips)

    U->>UI: 點擊「匯出 MP3 (192kbps)」或「存為影片配樂」
    UI->>Exp: exportMixdown(payload, options, abortSignal)
    Exp->>Exp: OfflineAudioContext 套用相同 DSP 鏈混音為 Stereo AudioBuffer
    alt 格式為 WAV
        Exp->>Exp: encodeWav16Bit(renderedBuffer)
        Exp-->>UI: 下載 .wav
    else 格式為 MP3 或存為影片配樂
        Exp->>W: postMessage(pcmInt16Chunks, [Transferable])
        loop 分塊編碼回報進度
            W-->>UI: onProgress(percent)
        end
        W-->>Exp: mp3Blob
        opt 選擇「一鍵存為影片配樂」
            Exp->>BGM: saveSharedBgm(title, durationMs, mp3Blob)
        end
        Exp-->>UI: 完成提示與下載／前往影片工作區按鈕
    end
```

### 2.3 Audio Export State Machine Diagram

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> VALIDATING: startExport(options)
    VALIDATING --> IDLE: emptyOrInvalid (showToast)
    VALIDATING --> RENDERING_OFFLINE: valid
    RENDERING_OFFLINE --> ENCODING_WAV: format == 'wav'
    RENDERING_OFFLINE --> ENCODING_MP3_WORKER: format == 'mp3'
    ENCODING_WAV --> SAVING_SHARED_BGM: saveToVideoBgm == true
    ENCODING_MP3_WORKER --> SAVING_SHARED_BGM: saveToVideoBgm == true
    ENCODING_WAV --> COMPLETED: saveToVideoBgm == false
    ENCODING_MP3_WORKER --> COMPLETED: saveToVideoBgm == false
    SAVING_SHARED_BGM --> COMPLETED: savedToSharedBgm
    RENDERING_OFFLINE --> CANCELLED: abortSignal
    ENCODING_MP3_WORKER --> CANCELLED: abortSignal (worker.terminate)
    RENDERING_OFFLINE --> FAILED: audioError
    ENCODING_MP3_WORKER --> FAILED: workerError
    COMPLETED --> IDLE: closeModal
    CANCELLED --> IDLE: resetState
    FAILED --> IDLE: resetState
```

---

## 3. Complete Annotated Directory Tree

```text
src/features/
├── hub/                                          # [EXTENDED] 升級支援第三工作區 'audio' 與共用 BGM 庫
│   ├── types/
│   │   └── project.types.ts                      # [MODIFY] ProjectKind 擴充為 'photo' | 'video' | 'audio'；新增 SharedBgmRecord
│   ├── storage/
│   │   ├── projectRepository.ts                  # [MODIFY] IndexedDB v2 新增 shared_bgm store
│   │   └── sharedBgmRepository.ts                # [CREATE] 跨工作區配樂直通車 CRUD（OPFS + IndexedDB）
│   ├── store/
│   │   └── useHubStore.ts                        # [MODIFY] activeWorkspace 擴充支援 'audio'
│   └── components/
│       ├── StudioHubPage.tsx                     # [MODIFY] 新增第三張毛玻璃主卡片「音樂剪輯」與音訊專案篩選
│       └── WorkspaceShell.tsx                    # [MODIFY] 掛載 React.lazy(() => import('../../audio'))
└── audio/
    ├── index.ts                                  # 模組唯一公開匯出（AudioStudioPage, Types）
    ├── types/
    │   └── audio.types.ts                        # Track、Clip、EQ、Export、Peaks、Error 契約
    ├── constants/
    │   └── audioConfig.ts                        # 12 軌／30 分鐘／200MB 護欄、行動端 10 分鐘警訊閾值、EQ 頻點常數
    ├── engine/
    │   ├── audioTimelineMath.ts                  # 純函數多軌時間軸運算（Trim、Split、移動防重疊、總長與上限驗證）
    │   ├── peaksCalculator.ts                    # 多解析度波形 Peaks 與 Peak Normalize 增益計算純函數
    │   ├── audioMediaPool.ts                     # OPFS 儲存、影片抽音解碼、參考計數 AudioBufferCache 與記憶體估算
    │   ├── trackDspGraph.ts                      # 預覽與離線匯出共用之 Web Audio DSP 節點鏈（EQ/Pan/Fade/Normalize/Limiter）
    │   ├── audioPlaybackEngine.ts                # 多軌精準排程播放器、即時 Mute/Solo/EQ/Pan 調變與 Master VU Meter
    │   ├── wavEncoder.ts                         # 零依賴 16-bit Stereo RIFF/WAVE 封裝純函數
    │   └── audioExportEngine.ts                  # OfflineAudioContext 混音協調器、WAV/MP3 Worker 排程與影片配樂寫入
    ├── workers/
    │   └── mp3Encoder.worker.ts                  # 獨立 Web Worker（@breezystack/lamejs 分塊編碼與進度回報）
    ├── store/
    │   └── useAudioStore.ts                      # Zustand 狀態機（12 軌、片段、50 步 Undo/Redo、縮放、行動警訊與自動存檔）
    ├── hooks/
    │   ├── useAudioPlayback.ts                   # 橋接 AudioPlaybackEngine、VU Meter rAF 與空白鍵／快捷鍵
    │   └── useWaveformDrag.ts                    # 播放頭拖曳、片段左右 Trim、淡入淡出把手與時間軸拖曳手勢
    ├── components/
    │   ├── AudioStudioPage.tsx                   # 音樂剪輯全螢幕響應式主容器（桌機／手機自適應）
    │   ├── AudioTopBar.tsx                       # 頂部毛玻璃欄（返回首頁、標題、Undo/Redo、Master VU 表、匯出）
    │   ├── AudioTransportBar.tsx                 # 播放／暫停、回頭、時間顯示、縮放滑桿與行動端效能警訊條
    │   ├── AudioTrackHeader.tsx                  # 單軌毛玻璃控制頭（軌名、Mute、Solo、音量、Pan、EQ 開關、刪除）
    │   ├── WaveformClipView.tsx                  # 虛擬化 Canvas 波形渲染、左右 Trim 與 Fade In/Out 視覺曲線
    │   ├── AudioMultiTrackTimeline.tsx           # 12 軌捲動舞台、時間刻度尺、同步播放頭與片段互動區
    │   ├── AudioInspectorDock.tsx                # 片段與音軌細調面板（Split、變速、Fade、Normalize、3 段 EQ、音量）
    │   └── AudioExportModal.tsx                  # 匯出彈窗（WAV / MP3 128-320kbps、一鍵存為影片配樂、進度與取消）
    └── __tests__/
        ├── audioTimelineMath.test.ts             # Split、Trim、12 軌與 30 分鐘上限純函數測試
        ├── peaksCalculator.test.ts               # Peaks 取樣與 Peak Normalize 增益計算測試
        ├── wavEncoder.test.ts                    # WAV RIFF Header 位元組與長度精準驗證測試
        └── useAudioStore.test.ts                 # 狀態機、Mute/Solo 互斥邏輯與 50 步 Undo/Redo 測試
```

---

## 4. Data Models, Schemas & Type Contracts

### 4.1 IndexedDB & OPFS Schema Upgrade (`ca_studio_projects_db` v2)

- **IndexedDB Upgrade (`v1 -> v2`)**：
  - 保留既有 `projects` 與 `media_blobs_fallback` stores。
  - 新增 `shared_bgm` Object Store（`keyPath: 'id'`，index `by_createdAt` on `createdAt`），儲存 `SharedBgmRecord`。
- **OPFS Directory Layout**：
  - `ca_studio_media/<projectId>/<assetId>.bin`（音訊專案原始素材）
  - `ca_studio_media/shared_bgm/<bgmId>.mp3`（一鍵存為影片配樂之成品音檔）

### 4.2 Domain TypeScript Interfaces (`audio.types.ts` & `project.types.ts`)

```ts
// Extended in src/features/hub/types/project.types.ts
export type ProjectKind = 'photo' | 'video' | 'audio';

export interface SharedBgmRecord {
  id: string;                 // crypto.randomUUID()
  title: string;              // 1..48 chars
  durationMs: number;
  mimeType: 'audio/mpeg' | 'audio/wav';
  opfsPath: string;           // ca_studio_media/shared_bgm/<id>.mp3
  sizeBytes: number;
  createdAt: number;
}

// src/features/audio/types/audio.types.ts
export interface ThreeBandEq {
  lowDb: number;              // 120 Hz lowshelf, [-12, 12], default 0
  midDb: number;              // 1000 Hz peaking, [-12, 12], default 0
  highDb: number;             // 8000 Hz highshelf, [-12, 12], default 0
}

export interface AudioClip {
  id: string;
  trackId: string;
  mediaAssetId: string;
  fileName: string;
  sourceDurationMs: number;
  trimStartMs: number;        // >= 0, < trimEndMs
  trimEndMs: number;          // <= sourceDurationMs
  timelineStartMs: number;    // >= 0 (free placement on track, no overlap within same track)
  speed: number;              // [0.5, 2.0], default 1.0
  fadeInMs: number;           // [0, effectiveDurationMs / 2], default 0
  fadeOutMs: number;          // [0, effectiveDurationMs / 2], default 0
  normalized: boolean;        // when true, applies target -1 dBFS gain from peakAmplitude
  peakAmplitude: number;      // (0, 1] precomputed during ingest
}

export interface AudioTrack {
  id: string;
  name: string;               // e.g. "音軌 1"
  colorHex: string;           // subtle glassmorphism accent color
  volume: number;             // [0, 2.0], default 1.0
  pan: number;                // [-1.0, 1.0], default 0
  muted: boolean;
  solo: boolean;
  eq: ThreeBandEq;
}

export interface AudioProjectPayload {
  tracks: AudioTrack[];       // 1..12 tracks
  clips: AudioClip[];
  masterVolume: number;       // [0, 1.5], default 1.0
}

export interface WaveformPeaks {
  peaksPerSecond: number;     // default 100 (desktop) or 50 (mobile long-form)
  minPeaks: Float32Array;
  maxPeaks: Float32Array;
  durationMs: number;
}

export type AudioExportFormat = 'wav' | 'mp3';
export type Mp3BitrateKbps = 128 | 192 | 320;

export interface AudioExportOptions {
  format: AudioExportFormat;
  mp3BitrateKbps: Mp3BitrateKbps; // ignored when format === 'wav'
  sampleRate: 44100 | 48000;      // default 44100
  fileName: string;
  saveToVideoBgmLibrary: boolean;
  onProgress: (percent: number, stage: 'mixing' | 'encoding' | 'saving') => void;
  signal: AbortSignal;
}

export type AudioErrorCode =
  | 'FILE_TOO_LARGE'
  | 'TRACK_LIMIT_EXCEEDED'
  | 'DURATION_EXCEEDED'
  | 'CLIP_OVERLAP_CONFLICT'
  | 'AUDIO_DECODE_FAILED'
  | 'EXPORT_ABORTED'
  | 'ENCODER_WORKER_FAILED'
  | 'STORAGE_QUOTA_EXCEEDED';

export interface AudioError {
  code: AudioErrorCode;
  message: string;
  recoverable: boolean;
}
```

### 4.3 Worker Message Contract (`mp3Encoder.worker.ts`)

- **Main → Worker (`Mp3WorkerRequest`)**:
  - `{ type: 'ENCODE'; jobId: string; channels: 1 | 2; sampleRate: number; bitrateKbps: Mp3BitrateKbps; leftPcm: Int16Array; rightPcm: Int16Array | null }`（以 Transferable 傳送緩衝區，零複製開銷）
- **Worker → Main (`Mp3WorkerResponse`)**:
  - `{ type: 'PROGRESS'; jobId: string; percent: number }`
  - `{ type: 'DONE'; jobId: string; mp3Buffer: ArrayBuffer }`（以 Transferable 回傳）
  - `{ type: 'ERROR'; jobId: string; message: string }`

---

## 5. Error Handling & Guardrail Contracts

| Error Code | Trigger Condition | Client Handling |
| --- | --- | --- |
| `FILE_TOO_LARGE` | 匯入音檔或影片檔 `> 200 MB` | 阻擋匯入並顯示毛玻璃 Toast：「單檔超過 200MB 上限」 |
| `TRACK_LIMIT_EXCEEDED` | 嘗試建立第 13 條音軌 | 停用「新增音軌」按鈕並提示上限 12 軌 |
| `DURATION_EXCEEDED` | 片段終點超過 `1,800,000 ms`（30 分鐘） | 阻擋該次放置／調慢並提示已達 30 分鐘專案上限 |
| `CLIP_OVERLAP_CONFLICT` | 同軌拖曳造成兩片段時間重疊 | 自動磁吸至鄰近片段邊界不覆蓋，或回報衝突並維持原位 |
| `AUDIO_DECODE_FAILED` | 影片無音軌或瀏覽器無法解碼該格式 | 顯示明確中文原因（如「此檔案不含音軌或編碼不受支援」） |
| `EXPORT_ABORTED` | 使用者取消匯出觸發 `AbortSignal` | 立即呼叫 `worker.terminate()` 釋放執行緒並重置進度 |
| `STORAGE_QUOTA_EXCEEDED` | OPFS／IndexedDB 配額已滿 | 提示前往 Studio Hub 清理舊專案釋放空間 |

---

## 6. Core Module & Function Signatures

1. **`src/features/audio/engine/audioTimelineMath.ts`**
   - `export function getAudioClipDurationMs(clip: Pick<AudioClip, 'trimStartMs' | 'trimEndMs' | 'speed'>): number`
   - `export function computeAudioProjectDurationMs(clips: AudioClip[]): number`
   - `export function splitAudioClipAtTime(clips: AudioClip[], clipId: string, playheadMs: number): Result<AudioClip[], AudioError>`
   - `export function trimAudioClip(clips: AudioClip[], clipId: string, nextTrimStartMs: number, nextTrimEndMs: number): Result<AudioClip[], AudioError>`
   - `export function moveAudioClip(clips: AudioClip[], clipId: string, targetTrackId: string, targetStartMs: number): Result<AudioClip[], AudioError>`（含同軌防重疊磁吸與 30 分鐘上限驗證）
   - `export function computeEffectiveTrackGain(track: AudioTrack, hasAnySolo: boolean): number`（有任一軌 `solo === true` 時，非 Solo 軌增益回傳 `0`）

2. **`src/features/audio/engine/peaksCalculator.ts`**
   - `export function computeWaveformPeaks(buffer: AudioBuffer, peaksPerSecond: number): { peaks: WaveformPeaks; peakAmplitude: number }`
   - `export function computeNormalizeGain(peakAmplitude: number, targetDbFs?: number): number`（預設 `-1 dBFS`，安全上限 `+24 dB` 防止純靜音爆噪）

3. **`src/features/audio/engine/trackDspGraph.ts`**
   - `export function scheduleTrackPlaybackGraph(ctx: BaseAudioContext, destination: AudioNode, tracks: AudioTrack[], clips: AudioClip[], bufferLookup: (assetId: string) => AudioBuffer | null, startOffsetMs: number, masterVolume: number): { stopAll: () => void; trackNodes: Map<string, TrackLiveNodes> }`

4. **`src/features/audio/engine/wavEncoder.ts`**
   - `export function encodeAudioBufferToWav(buffer: AudioBuffer): ArrayBuffer`（標準 44-byte RIFF/WAVE header + 16-bit signed little-endian interleaved PCM）

5. **`src/features/audio/engine/audioExportEngine.ts`**
   - `export class AudioExportEngine`
     - `exportMixdown(payload: AudioProjectPayload, bufferLookup: (assetId: string) => AudioBuffer | null, options: AudioExportOptions): Promise<Result<{ blob: Blob; fileName: string; sharedBgmId?: string }, AudioError>>`

---

## 7. UI Component Hierarchy & Design System Tokens

### 7.1 Workspace View Map（Studio Hub 升級）

| Workspace State | Mounted Component | Back Navigation | Recent Projects Filter |
| --- | --- | --- | --- |
| `'hub'` | `StudioHubPage`（三主入口卡片：修圖／剪片／音樂） | — | `全部 / 照片 / 影片 / 音訊` |
| `'photo'` | Existing Photo Studio | 返回首頁（自動保存） | `kind: 'photo'` |
| `'video'` | `VideoStudioPage`（整合讀取 `sharedBgmRepository`） | 返回首頁（自動保存） | `kind: 'video'` |
| `'audio'` | `AudioStudioPage`（`React.lazy`） | 返回首頁（自動保存） | `kind: 'audio'` |

### 7.2 Glassmorphism Layout & Responsive Strategy
- 沿用 CA Studio 深色背景（`bg-neutral-950`）與毛玻璃面板（`bg-white/10 backdrop-blur-xl border border-white/15`）。
- **Desktop (`>= 1024px`)**：頂部控制列 ＋ 播放與縮放列 ＋ 中段全寬多軌波形時間軸（左側固定 `180px` 音軌控制頭、右側虛擬化波形區） ＋ 底部毛玻璃細調面板（EQ／Fade／變速／Normalize）。
- **Mobile (`< 1024px`)**：精簡音軌控制頭（`96px` 折疊式展開控制）＋ 全寬觸控波形區 ＋ 底部毛玻璃工具抽屜；當行動端總長 `> 10 分鐘` 時於 TransportBar 下方顯示可收合琥珀色毛玻璃效能提示條。

---

## 8. Environment Variables, Configuration & Security

| NAME | Required | Scope | Example/Format | Purpose |
| --- | --- | --- | --- | --- |
| *(None)* | No | Client-only | — | 音樂剪輯 100% 純前端本機運算與 OPFS／IndexedDB 儲存，無新增環境變數 |

- **Security & Privacy**：音檔與影片抽音全程留存於本機 OPFS 與瀏覽器記憶體，零外部上傳；檔名與軌名一律以純文字渲染防 XSS。
- **Performance Budgets**：
  - 波形視窗捲動與縮放渲染：單幀 `<= 16.6 ms`（60fps，嚴格只繪製可視時間範圍的 Peaks）。
  - MP3 Worker 編碼期間主執行緒 UI 互動延遲：`< 50 ms`（進度條與取消按鈕全程即時回應）。
  - 行動端記憶體防線：共用 `AudioBufferCache` 參考計數，超過 `250 MB` 或 `10 分鐘` 立即顯示效能警訊並調降 `peaksPerSecond` 至 `50`。
