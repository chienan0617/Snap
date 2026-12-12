# CA Studio — Audio Studio Implementation Tasks (`TASKS.md`)

## 1. Execution Rules & Parallelization Legend

- 核取方塊狀態：`- [ ]` Pending、`- [/]` In Progress、`- [x]` Verified Done。
- 並行標記：
  - `[SEQUENTIAL]`：具下游依賴或修改共用檔案，必須單獨循序執行。
  - `[PARALLEL-SAFE: Group X]`：檔案完全不重疊，可派發平行 Subagent 同步實作。
- **強制規則**：Phase N 尚未通過 `docs/dev-plan/VERIFICATION.md` 對應 Gate（Exit Code `0`）前，禁止開始 Phase N+1。

## 2. Phase Overview & Dependency Graph

```mermaid
flowchart LR
    P0["Phase 0: Repo Audit & Core Contracts"] --> P1["Phase 1: Pure Audio Math, Peaks & WAV"]
    P0 --> P2["Phase 2: OPFS Media Pool, DSP & MP3 Worker"]
    P1 --> P2
    P1 --> P3["Phase 3: Hub Tri-Mode & Shared BGM Bridge"]
    P2 --> P4["Phase 4: Audio Studio Glassmorphism UI"]
    P3 --> P4
    P4 --> P5["Phase 5: Automated & Dual-Viewport Browser QA"]
```

| Phase | Name | Goal | Task IDs | Parallel Subagent Groups | Phase Gate |
| --- | --- | --- | --- | --- | --- |
| Phase 0 | Repo Audit & Contracts | 盤點現有 Hub／Video 結構、安裝 `@breezystack/lamejs` 並建立音訊型別與常數 | `T0.1`, `T0.2` | None | `tsc --noEmit` 通過 |
| Phase 1 | Pure Math, Peaks & WAV | 完成多軌時間軸數學、波形 Peaks／Normalize 計算、WAV 編碼器與 Zustand Store | `T1.1`, `T1.2`, `T1.3`, `T1.4` | `Group A` (`T1.1`, `T1.2`, `T1.3`) | `vitest run src/features/audio` 通過 |
| Phase 2 | Media Pool, DSP & Export | 完成 OPFS 媒體池（含影片抽音）、共用 Web Audio DSP 鏈、播放器與 MP3 Worker 匯出器 | `T2.1`, `T2.2`, `T2.3`, `T2.4` | `Group B` (`T2.1`, `T2.3`) | `tsc --noEmit && npm run lint` 通過 |
| Phase 3 | Hub Tri-Mode & BGM Bridge | 升級 Studio Hub 為三模式首頁、建立跨工作區 `sharedBgmRepository` 並銜接影片工作區 | `T3.1`, `T3.2` | None | `tsc --noEmit && npm run build` 通過 |
| Phase 4 | Audio Studio UI | 建置響應式毛玻璃多軌波形工作台、手勢、細調面板與匯出彈窗並掛載懶載入入口 | `T4.1`, `T4.2`, `T4.3`, `T4.4`, `T4.5` | `Group C` (`T4.1`, `T4.2`, `T4.3`) | `tsc --noEmit && npm run lint && npm run build` 通過 |
| Phase 5 | QA & Browser Verification | 執行全套單元測試與 Antigravity Browser 雙端 8 條 User Journeys 驗收 | `T5.1`, `T5.2` | None | `VERIFICATION.md` 全數通過 |

---

## 3. Detailed Phase & Atomic Task Breakdown

### Phase 0: Repo Audit & Core Contracts

#### - [x] `T0.1`: 盤點既有 Studio Hub／Video 結構並安裝 `@breezystack/lamejs`

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `None`
- **Files**:
  - `MODIFY`: `package.json`（新增唯一核准套件 `@breezystack/lamejs`）
- **Contracts Referenced**: `AGENTS.md` Section 2 (`@breezystack/lamejs`).
- **Signatures to Implement**:
  - N/A（專案盤點與套件安裝）
- **Step-by-Step Implementation Logic**:
  1. 盤點既有 `src/features/hub/` 與 `src/features/video/` 檔案是否存在；若既有專案尚未建立 Studio Hub，記錄真實入口檔路徑並在 Artifact 確認整合策略。
  2. 執行 `npm install @breezystack/lamejs` 並確認 Vite Worker 打包相容。
- **Edge Cases & Error Handling**:
  - 若環境尚未安裝 `vitest` 或 `@types`，於 Artifact 明確列出不擅自安裝未核准套件。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run build` 退出碼為 `0`。

#### - [x] `T0.2`: 建立音樂剪輯型別契約與長篇 Podcast 護欄常數

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T0.1`
- **Files**:
  - `CREATE`: `src/features/audio/types/audio.types.ts`
  - `CREATE`: `src/features/audio/constants/audioConfig.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.2–4.3 (`AudioTrack`, `AudioClip`, `ThreeBandEq`, `WaveformPeaks`, `AudioExportOptions`, `AudioError`).
- **Signatures to Implement**:
  - Export all interfaces and `MAX_AUDIO_TRACKS = 12`, `MAX_AUDIO_DURATION_MS = 1_800_000`, `MAX_AUDIO_FILE_BYTES = 209_715_200`, `MOBILE_WARN_DURATION_MS = 600_000`, `EQ_FREQUENCIES = { low: 120, mid: 1000, high: 8000 }`, `SPEED_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2]`.
- **Step-by-Step Implementation Logic**:
  1. 完整撰寫 `audio.types.ts` 與 Worker 訊息契約型別。
  2. 撰寫 `audioConfig.ts` 定義 12 軌毛玻璃預設色票、護欄上限與 EQ 預設值。
- **Edge Cases & Error Handling**:
  - 確保所有數值邊界常數以 `as const` 鎖定。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit` 退出碼為 `0`。

---

### Phase 1: Pure Audio Math, Peaks, WAV & Store

#### - [x] `T1.1`: 實作純函數多軌時間軸數學引擎與單元測試

- **Concurrency**: `[PARALLEL-SAFE: Group A]`
- **Depends On**: `T0.2`
- **Files**:
  - `CREATE`: `src/features/audio/engine/audioTimelineMath.ts`
  - `CREATE`: `src/features/audio/__tests__/audioTimelineMath.test.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 6 (`audioTimelineMath.ts`).
- **Signatures to Implement**:
  - Export `getAudioClipDurationMs`, `computeAudioProjectDurationMs`, `splitAudioClipAtTime`, `trimAudioClip`, `moveAudioClip`, `computeEffectiveTrackGain`, `validateAudioProjectLimits`.
- **Step-by-Step Implementation Logic**:
  1. 實作變速後有效時長、30 分鐘總長驗證與 12 軌上限驗證。
  2. `splitAudioClipAtTime` 依 `speed` 反算來源切點並按比例重算左右段合法 `fadeInMs / fadeOutMs`（避免淡入淡出總和超過新片段長度）。
  3. `moveAudioClip` 檢查同軌是否與其他片段重疊，若重疊自動磁吸至最近無衝突邊界或回傳 `CLIP_OVERLAP_CONFLICT`。
  4. `computeEffectiveTrackGain` 實作 Mute 與 Solo 優先權邏輯。
  5. 撰寫單元測試覆蓋 Split、Trim 最小 100ms 邊界、同軌防重疊、Solo 互斥與 30 分鐘上限。
- **Edge Cases & Error Handling**:
  - `fadeInMs + fadeOutMs > effectiveDurationMs` 時自動等比縮減至合法範圍。
- **Done Gate (Observable Verification)**:
  - `npx vitest run src/features/audio/__tests__/audioTimelineMath.test.ts` 全數通過。

#### - [x] `T1.2`: 實作多解析度波形 Peaks 與音量標準化計算器

- **Concurrency**: `[PARALLEL-SAFE: Group A]`
- **Depends On**: `T0.2`
- **Files**:
  - `CREATE`: `src/features/audio/engine/peaksCalculator.ts`
  - `CREATE`: `src/features/audio/__tests__/peaksCalculator.test.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 6 (`peaksCalculator.ts`).
- **Signatures to Implement**:
  - `export function computeWaveformPeaks(buffer: AudioBuffer, peaksPerSecond: number): { peaks: WaveformPeaks; peakAmplitude: number }`
  - `export function computeNormalizeGain(peakAmplitude: number, targetDbFs?: number): number`
- **Step-by-Step Implementation Logic**:
  1. 跨聲道取樣每個時間槽（`samplesPerPeak = Math.floor(sampleRate / peaksPerSecond)`）的最小值與最大值填入 `minPeaks` / `maxPeaks`，同時記錄全局最大絕對振幅 `peakAmplitude`。
  2. `computeNormalizeGain` 計算 `10^(targetDbFs/20) / peakAmplitude`，對極小靜音（`< 0.001`）回傳 `1.0` 避免放大底噪，並上限夾限至 `15.85`（`+24 dB`）。
  3. 撰寫單元測試驗證正弦波、靜音與過小訊號的計算結果。
- **Edge Cases & Error Handling**:
  - 空長度 `AudioBuffer` 回傳安全空陣列且不拋出除以零。
- **Done Gate (Observable Verification)**:
  - `npx vitest run src/features/audio/__tests__/peaksCalculator.test.ts` 全數通過。

#### - [x] `T1.3`: 實作零依賴 16-bit WAV 封裝編碼器與測試

- **Concurrency**: `[PARALLEL-SAFE: Group A]`
- **Depends On**: `T0.2`
- **Files**:
  - `CREATE`: `src/features/audio/engine/wavEncoder.ts`
  - `CREATE`: `src/features/audio/__tests__/wavEncoder.test.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 6 (`wavEncoder.ts`).
- **Signatures to Implement**:
  - `export function encodeAudioBufferToWav(buffer: AudioBuffer): ArrayBuffer`
- **Step-by-Step Implementation Logic**:
  1. 寫入標準 44-byte RIFF / WAVE / `fmt ` / `data` Little-Endian header（AudioFormat = `1` PCM, BitsPerSample = `16`）。
  2. 交錯寫入各聲道 Float32 樣本，先 clamp 至 `[-1.0, 1.0]` 再轉為有號 16-bit 整數（`s < 0 ? s * 0x8000 : s * 0x7FFF`）。
  3. 撰寫單元測試驗證 RIFF/WAVE 標頭魔術字、檔案總位元組數（`44 + samples * channels * 2`）與極值轉換正確性。
- **Edge Cases & Error Handling**:
  - 支援單聲道與立體聲自動適配；輸入 `NaN` 樣本安全轉為 `0`。
- **Done Gate (Observable Verification)**:
  - `npx vitest run src/features/audio/__tests__/wavEncoder.test.ts` 全數通過。

#### - [x] `T1.4`: 實作 Audio Studio Zustand 狀態與 50 步 Undo/Redo

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T1.1`
- **Files**:
  - `CREATE`: `src/features/audio/store/useAudioStore.ts`
  - `CREATE`: `src/features/audio/__tests__/useAudioStore.test.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.2 (`AudioProjectPayload`).
- **Signatures to Implement**:
  - `export const useAudioStore: UseBoundStore<StoreApi<AudioStoreState & AudioStoreActions>>`
- **Step-by-Step Implementation Logic**:
  1. 管理 `tracks`、`clips`、`masterVolume`、`currentTimeMs`、`isPlaying`、`zoomPxPerSec`、`selectedTrackId`、`selectedClipId`、`mobilePerfWarningVisible`、`undoStack`（上限 50）、`redoStack` 與 `exportState`。
  2. 實作音軌 CRUD（含 12 軌上限檢查）、片段匯入／Split／Trim／Move／Speed／Fade／Normalize、EQ／Pan／Mute／Solo 更新與 Undo/Redo。
  3. 偵測行動端且 `totalDurationMs > 600_000` 時自動開啟 `mobilePerfWarningVisible`。
  4. 撰寫單元測試覆蓋 12 軌上限、Mute/Solo、Split＋Undo＋Redo 與 50 步堆疊裁剪。
- **Edge Cases & Error Handling**:
  - 刪除音軌時連帶移除該軌底下所有片段，並釋放不再被引用的 `mediaAssetId`。
- **Done Gate (Observable Verification)**:
  - `npx vitest run src/features/audio/__tests__/useAudioStore.test.ts` 全數通過。

---

### Phase 2: Media Pool, DSP & Export Engines

#### - [x] `T2.1`: 實作 OPFS 音訊媒體池（含影片抽音與參考計數快取）

- **Concurrency**: `[PARALLEL-SAFE: Group B]`
- **Depends On**: `T1.2`
- **Files**:
  - `CREATE`: `src/features/audio/engine/audioMediaPool.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.1 & Section 5.
- **Signatures to Implement**:
  - `export class AudioMediaPool { ingestFile(projectId: string, file: File, isMobile: boolean): Promise<Result<IngestedAudioAsset, AudioError>>; loadExistingAsset(projectId: string, assetId: string, isMobile: boolean): Promise<Result<AudioBuffer, AudioError>>; getBuffer(assetId: string): AudioBuffer | null; getPeaks(assetId: string): WaveformPeaks | null; releaseUnusedAssets(activeAssetIds: Set<string>): void; getEstimatedMemoryBytes(): number; dispose(): void; }`
- **Step-by-Step Implementation Logic**:
  1. 檢查 `file.size <= MAX_AUDIO_FILE_BYTES`（200MB）；支援音檔與 `video/mp4`、`video/quicktime`（影片抽音）。
  2. 將原始檔寫入 OPFS `ca_studio_media/<projectId>/<assetId>.bin`（無 OPFS 時降級 IndexedDB）。
  3. 使用共用離屏 `AudioContext.decodeAudioData()` 解碼 PCM，呼叫 `computeWaveformPeaks`（行動端長檔降為 `50 peaks/sec`）並存入以 `assetId` 為鍵的快取表。
  4. `releaseUnusedAssets` 回收未被引用的 `AudioBuffer` 以降低記憶體峰值。
- **Edge Cases & Error Handling**:
  - 無音軌之靜音影片檔導致 `decodeAudioData` 失敗時，捕捉並回傳 `AUDIO_DECODE_FAILED` 明確提示。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T2.2`: 實作共用 Web Audio DSP 節點鏈與即時多軌播放器

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T1.1`, `T2.1`
- **Files**:
  - `CREATE`: `src/features/audio/engine/trackDspGraph.ts`
  - `CREATE`: `src/features/audio/engine/audioPlaybackEngine.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 2.1 (`ADR-001`) & Section 6 (`trackDspGraph.ts`).
- **Signatures to Implement**:
  - `export function scheduleTrackPlaybackGraph(...): ScheduledGraphHandle`
  - `export class AudioPlaybackEngine`（含 `play`, `pause`, `seekTo`, `updateTrackLiveParams`, `getMasterPeakLevel`, `dispose`）
- **Step-by-Step Implementation Logic**:
  1. `scheduleTrackPlaybackGraph` 為每條音軌建立：`LowShelf(120Hz)` -> `Peaking(1000Hz, Q=1)` -> `HighShelf(8000Hz)` -> `StereoPannerNode` -> `TrackGainNode` -> `MasterGainNode` -> `DynamicsCompressorNode`（軟限幅防爆音）-> `destination`。
  2. 為每個在播放位置之後的 `AudioClip` 建立 `AudioBufferSourceNode`（套用 `playbackRate = clip.speed`）與 `ClipGainNode`（套用 `normalizeGain` 與精準 `linearRampToValueAtTime` Fade In/Out 自動化）。
  3. `AudioPlaybackEngine` 額外掛載 `AnalyserNode` 供頂部 Master VU 表即時讀取左右聲道峰值，並支援播放中即時調整 Mute/Solo/Volume/Pan/EQ 免重新啟動播放。
- **Edge Cases & Error Handling**:
  - 遵守瀏覽器 Autoplay Policy：於使用者點擊播放手勢內呼叫 `audioContext.resume()`。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T2.3`: 實作獨立 MP3 背景編碼 Web Worker

- **Concurrency**: `[PARALLEL-SAFE: Group B]`
- **Depends On**: `T0.2`
- **Files**:
  - `CREATE`: `src/features/audio/workers/mp3Encoder.worker.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.3 (Worker Message Contract).
- **Signatures to Implement**:
  - Dedicated Web Worker message handler (`self.onmessage`) implementing `Mp3WorkerRequest` -> `Mp3WorkerResponse`.
- **Step-by-Step Implementation Logic**:
  1. 匯入 `@breezystack/lamejs` 的 `Mp3Encoder`，以 `1152` samples 為一個 MPEG frame 批次循環編碼 `leftPcm` / `rightPcm`。
  2. 每處理約 5% 進度回傳 `{ type: 'PROGRESS', jobId, percent }`，編碼結束呼叫 `encoder.flush()` 合併所有 `Uint8Array` 並透過 Transferable 回傳 `{ type: 'DONE', jobId, mp3Buffer }`。
- **Edge Cases & Error Handling**:
  - 捕捉任何編碼例外並回傳 `{ type: 'ERROR', jobId, message }`，禁止無聲當掉。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T2.4`: 實作離線混音與雙格式匯出協調引擎

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T1.3`, `T2.2`, `T2.3`
- **Files**:
  - `CREATE`: `src/features/audio/engine/audioExportEngine.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 2.3 & Section 6 (`AudioExportEngine`).
- **Signatures to Implement**:
  - `export class AudioExportEngine`
- **Step-by-Step Implementation Logic**:
  1. 計算 `totalDurationMs`，建立 `OfflineAudioContext(2, Math.ceil(totalDurationMs / 1000 * sampleRate), sampleRate)` 並呼叫 `scheduleTrackPlaybackGraph()` 執行離線高品質混音。
  2. 若 `format === 'wav'`：呼叫 `encodeAudioBufferToWav(renderedBuffer)` 包裝為 `Blob`。
  3. 若 `format === 'mp3'`：將 Float32 聲道轉換為 `Int16Array`，啟動 `new Worker(new URL('../workers/mp3Encoder.worker.ts', import.meta.url), { type: 'module' })` 傳送 Transferable，並監聽 `signal.addEventListener('abort', () => worker.terminate())`。
  4. 若 `saveToVideoBgmLibrary === true`：同步寫入 `sharedBgmRepository`。
- **Edge Cases & Error Handling**:
  - 匯出完成、失敗或取消後一律在 `finally` 呼叫 `worker.terminate()`。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

---

### Phase 3: Studio Hub Tri-Mode Upgrade & Shared BGM Bridge

#### - [x] `T3.1`: 建立跨工作區配樂直通車儲存層並升級 IndexedDB Schema

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T0.2`
- **Files**:
  - `MODIFY`: `src/features/hub/types/project.types.ts`（新增 `'audio'` 與 `SharedBgmRecord`）
  - `MODIFY`: `src/features/hub/storage/projectRepository.ts`（IndexedDB v2 新增 `shared_bgm` store）
  - `CREATE`: `src/features/hub/storage/sharedBgmRepository.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.1–4.2 (`SharedBgmRecord`).
- **Signatures to Implement**:
  - `export interface SharedBgmRepository { list(): Promise<SharedBgmRecord[]>; save(title: string, durationMs: number, blob: Blob): Promise<Result<SharedBgmRecord, AudioError>>; readBlob(record: SharedBgmRecord): Promise<Blob | null>; remove(id: string): Promise<void>; }`
- **Step-by-Step Implementation Logic**:
  1. 升級 `ca_studio_projects_db` 至 v2，無損保留既有照片與影片專案資料，並建立 `shared_bgm` store。
  2. 實作 `sharedBgmRepository`，將音檔存入 OPFS `ca_studio_media/shared_bgm/` 並寫入元資料至 IndexedDB。
- **Edge Cases & Error Handling**:
  - 確保已存在 v1 資料庫的使用者升級至 v2 時不遺失既有近期專案。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npx vitest run src/features/hub` 退出碼為 `0`。

#### - [x] `T3.2`: 升級 Studio Hub 首頁為三主入口並串接影片配樂清單

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T3.1`
- **Files**:
  - `MODIFY`: `src/features/hub/store/useHubStore.ts`
  - `MODIFY`: `src/features/hub/components/StudioHubPage.tsx`
  - `MODIFY`: `src/features/hub/components/WorkspaceShell.tsx`
  - `MODIFY`: *(影片工作區配樂選單元件：讀取 `sharedBgmRepository.list()` 顯示「來自音樂剪輯」分頁)*
- **Contracts Referenced**: `ARCHITECTURE.md` Section 7.1.
- **Signatures to Implement**:
  - Update `StudioHubPage` to display 3 glassmorphism hero cards (修圖工作室 / 影片剪輯 / 音樂剪輯) and Recent Projects audio filter.
- **Step-by-Step Implementation Logic**:
  1. 於 `StudioHubPage` 新增第三張毛玻璃主卡片「**音樂剪輯**（多軌波形混音、3 段 EQ、影片抽音與 MP3／WAV 匯出）」，並於近期專案篩選列加入「音訊」。
  2. 於影片工作區的配樂選單接入 `sharedBgmRepository.list()`，讓使用者在音樂工作區一鍵存檔的配樂立即顯示並可套用。
- **Edge Cases & Error Handling**:
  - 桌機呈現 3 欄對稱主卡片，手機呈現 1 欄堆疊卡片，無水平溢位。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint && npm run build` 退出碼為 `0`。

---

### Phase 4: Audio Studio Glassmorphism UI

#### - [x] `T4.1`: 實作頂部控制列、播放運輸列與即時 VU 表

- **Concurrency**: `[PARALLEL-SAFE: Group C]`
- **Depends On**: `T1.4`, `T2.2`
- **Files**:
  - `CREATE`: `src/features/audio/hooks/useAudioPlayback.ts`
  - `CREATE`: `src/features/audio/components/AudioTopBar.tsx`
  - `CREATE`: `src/features/audio/components/AudioTransportBar.tsx`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 7.2.
- **Signatures to Implement**:
  - `export function AudioTopBar(props: { onBackToHub: () => void; onOpenExport: () => void; vuLevel: number }): JSX.Element`
  - `export function AudioTransportBar(props: { onTogglePlay: () => void; onRewind: () => void; onImportFiles: (files: FileList) => void }): JSX.Element`
- **Step-by-Step Implementation Logic**:
  1. `AudioTopBar`：返回首頁按鈕、自動儲存狀態燈、Undo／Redo、即時 Master VU 雙色毛玻璃分貝條（超過 0 dB 亮紅警告）與「匯出」按鈕。
  2. `AudioTransportBar`：播放／暫停、歸零、時間顯示（`MM:SS.ms / MM:SS.ms`）、匯入音檔／影片抽音按鈕、時間軸縮放滑桿，以及行動端超過 10 分鐘時的可收合效能警訊條。
  3. `useAudioPlayback` 綁定空白鍵播放／暫停與 `Cmd/Ctrl+Z` 復原。
- **Edge Cases & Error Handling**:
  - 輸入專案名稱時暫停空白鍵播放快捷鍵。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T4.2`: 實作虛擬化波形片段元件與多軌時間軸

- **Concurrency**: `[PARALLEL-SAFE: Group C]`
- **Depends On**: `T1.4`, `T2.1`
- **Files**:
  - `CREATE`: `src/features/audio/hooks/useWaveformDrag.ts`
  - `CREATE`: `src/features/audio/components/AudioTrackHeader.tsx`
  - `CREATE`: `src/features/audio/components/WaveformClipView.tsx`
  - `CREATE`: `src/features/audio/components/AudioMultiTrackTimeline.tsx`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 8 (60fps 虛擬化波形渲染預算).
- **Signatures to Implement**:
  - `export function WaveformClipView(props: { clip: AudioClip; peaks: WaveformPeaks | null; zoomPxPerSec: number; viewportStartMs: number; viewportEndMs: number; isSelected: boolean }): JSX.Element`
  - `export function AudioMultiTrackTimeline(props: { mediaPool: AudioMediaPool; onSeek: (timeMs: number) => void }): JSX.Element`
- **Step-by-Step Implementation Logic**:
  1. `WaveformClipView` 僅計算與可視區間 `[viewportStartMs, viewportEndMs]` 交集的像素區段並於 `<canvas>` 繪製對稱毛玻璃波形、半透明 Fade In/Out 漸層斜線與左右 Trim 把手。
  2. `AudioTrackHeader` 提供 Mute (`M`)、Solo (`S`)、音量滑桿、聲像 Pan 旋鈕／滑桿、EQ 切換與刪除按鈕。
  3. `AudioMultiTrackTimeline` 支援新增音軌（上限 12 軌）、時間刻度尺、可拖曳播放頭與片段水平／跨軌移動。
- **Edge Cases & Error Handling**:
  - 高倍縮放時限制單一 Canvas 寬度不超過瀏覽器上限（`<= 4096px`），以 CSS `translateX` 定位可視切片避免 Canvas 空白失效。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T4.3`: 實作片段細調面板與雙格式匯出彈窗

- **Concurrency**: `[PARALLEL-SAFE: Group C]`
- **Depends On**: `T1.4`, `T2.4`
- **Files**:
  - `CREATE`: `src/features/audio/components/AudioInspectorDock.tsx`
  - `CREATE`: `src/features/audio/components/AudioExportModal.tsx`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.2 (`AudioExportOptions`, `ThreeBandEq`).
- **Signatures to Implement**:
  - `export function AudioInspectorDock(): JSX.Element`
  - `export function AudioExportModal(props: { isOpen: boolean; onClose: () => void; mediaPool: AudioMediaPool }): JSX.Element | null`
- **Step-by-Step Implementation Logic**:
  1. `AudioInspectorDock`：依據目前選取片段或音軌顯示「分割（Split）」、「變速（0.5x–2x）」、「淡入／淡出（秒數滑桿）」、「一鍵標準化（Normalize）」與「3 段 EQ（Low / Mid / High ±12dB）」毛玻璃控制項。
  2. `AudioExportModal`：切換 WAV（無損）或 MP3（128 / 192 / 320 kbps）、勾選「同時存為 CA Studio 影片配樂」、顯示階段進度條（`混音中 -> MP3 編碼中 -> 儲存中`）、取消按鈕與完成後「下載音檔」及「立即前往影片剪輯使用」按鈕。
- **Edge Cases & Error Handling**:
  - 未選取任何片段時顯示引導提示；匯出期間鎖定設定切換避免中途變更參數。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T4.4`: 組裝 AudioStudioPage 與公開匯出入口

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T4.1`, `T4.2`, `T4.3`
- **Files**:
  - `CREATE`: `src/features/audio/components/AudioStudioPage.tsx`
  - `CREATE`: `src/features/audio/index.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 2.1, Section 7.2.
- **Signatures to Implement**:
  - `export function AudioStudioPage(props: { projectId: string }): JSX.Element`
- **Step-by-Step Implementation Logic**:
  1. 整合 `AudioMediaPool`、`AudioPlaybackEngine`、`AudioTopBar`、`AudioTransportBar`、`AudioMultiTrackTimeline`、`AudioInspectorDock` 與 `AudioExportModal`。
  2. 開啟舊專案時從 IndexedDB 載入 `AudioProjectPayload` 並還原 OPFS 媒體至 `AudioMediaPool`；退出或卸載時確實釋放 `AudioContext` 與 `AudioBufferCache` 並保存最新草稿。
- **Edge Cases & Error Handling**:
  - 空白專案提供大面積拖放區，同時提示支援音檔與 MP4/MOV 影片抽音。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T4.5`: 完成 WorkspaceShell 懶載入掛載與全專案建置驗證

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T3.2`, `T4.4`
- **Files**:
  - `MODIFY`: `src/features/hub/components/WorkspaceShell.tsx`（掛載 `React.lazy(() => import('../../audio'))`）
- **Contracts Referenced**: `ARCHITECTURE.md` Section 7.1.
- **Signatures to Implement**:
  - Connect lazy `AudioStudioPage` with glassmorphism `<Suspense>` fallback.
- **Step-by-Step Implementation Logic**:
  1. 確認 Vite 打包將 `AudioStudioPage` 與 `mp3Encoder.worker.ts` 拆分為獨立懶載入 chunk。
  2. 驗證從 Studio Hub 自由切換修圖、影片、音樂三工作區無狀態殘留。
- **Edge Cases & Error Handling**:
  - 切換離開音樂工作區時強制停止播放，避免背景持續出聲。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint && npm run build` 退出碼為 `0`。

---

### Phase 5: Automated & Dual-Viewport Browser QA

#### - [ ] `T5.1`: 執行全套單元測試與打包檢查

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T4.5`
- **Files**:
  - `MODIFY`: `src/features/audio/__tests__/*.test.ts`（補強回歸測試）
- **Contracts Referenced**: `VERIFICATION.md` Section 2 & Section 5.
- **Signatures to Implement**:
  - N/A（測試驗證）
- **Step-by-Step Implementation Logic**:
  1. 執行 `npx tsc --noEmit && npm run lint && npx vitest run src/features/audio src/features/hub && npm run build`。
  2. 驗證 Worker chunk 與主 bundle 正確分離。
- **Edge Cases & Error Handling**:
  - 零警告、零跳過測試。
- **Done Gate (Observable Verification)**:
  - 全套 Terminal 指令退出碼為 `0`。

#### - [ ] `T5.2`: 執行 Antigravity Browser 雙端視覺與端對端音訊驗收

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T5.1`
- **Files**:
  - *(僅驗收；若有視覺或互動缺陷則修正後重跑 Gate)*
- **Contracts Referenced**: `VERIFICATION.md` Section 4.
- **Signatures to Implement**:
  - N/A（瀏覽器實機驗收）
- **Step-by-Step Implementation Logic**:
  1. 啟動 `npm run dev`，依序於 `1440x900`、`768x1024` 與 `390x844` 視口跑完 `VERIFICATION.md` Section 4 全部 8 條 User Journeys。
  2. 驗證匯出之 WAV 與 MP3 皆可正常播放，且「一鍵存為影片配樂」後進入影片剪輯工作區可立即看到並套用該音檔。
- **Edge Cases & Error Handling**:
  - Console 零錯誤、零未關閉 `AudioContext` 警告。
- **Done Gate (Observable Verification)**:
  - `VERIFICATION.md` Section 4 全部 8 條 Journey 皆通過並保存截圖紀錄。

---

## 4. File-to-Task Coverage Matrix

| File Path | Creating Task | Modifying Tasks | Notes |
| --- | --- | --- | --- |
| `package.json` | *(Existing)* | `T0.1` | 僅新增 `@breezystack/lamejs` |
| `src/features/hub/types/project.types.ts` | *(Existing)* | `T3.1` | 擴充 `'audio'` 與 `SharedBgmRecord` |
| `src/features/hub/storage/projectRepository.ts` | *(Existing)* | `T3.1` | IndexedDB v2 升級 |
| `src/features/hub/storage/sharedBgmRepository.ts` | `T3.1` | — | 跨工作區配樂直通車 |
| `src/features/hub/store/useHubStore.ts` | *(Existing)* | `T3.2` | 支援 `'audio'` 視圖 |
| `src/features/hub/components/StudioHubPage.tsx` | *(Existing)* | `T3.2` | 三主入口毛玻璃首頁 |
| `src/features/hub/components/WorkspaceShell.tsx` | *(Existing)* | `T3.2`, `T4.5` | 循序整合，掛載懶載入 |
| `src/features/audio/types/audio.types.ts` | `T0.2` | — | 音訊與 Worker 契約 |
| `src/features/audio/constants/audioConfig.ts` | `T0.2` | — | 12 軌／30 分鐘／200MB 常數 |
| `src/features/audio/engine/audioTimelineMath.ts` | `T1.1` | — | 多軌時間軸純函數 |
| `src/features/audio/__tests__/audioTimelineMath.test.ts` | `T1.1` | `T5.1` | 時間軸單元測試 |
| `src/features/audio/engine/peaksCalculator.ts` | `T1.2` | — | 波形 Peaks 與 Normalize |
| `src/features/audio/__tests__/peaksCalculator.test.ts` | `T1.2` | `T5.1` | Peaks 單元測試 |
| `src/features/audio/engine/wavEncoder.ts` | `T1.3` | — | 零依賴 WAV 編碼器 |
| `src/features/audio/__tests__/wavEncoder.test.ts` | `T1.3` | `T5.1` | WAV 標頭與 PCM 測試 |
| `src/features/audio/store/useAudioStore.ts` | `T1.4` | — | Zustand 狀態與 50 步 Undo/Redo |
| `src/features/audio/__tests__/useAudioStore.test.ts` | `T1.4` | `T5.1` | 狀態機單元測試 |
| `src/features/audio/engine/audioMediaPool.ts` | `T2.1` | — | OPFS 媒體池與影片抽音 |
| `src/features/audio/engine/trackDspGraph.ts` | `T2.2` | — | 預覽與匯出共用 DSP 鏈 |
| `src/features/audio/engine/audioPlaybackEngine.ts` | `T2.2` | — | 即時多軌播放與 VU 表 |
| `src/features/audio/workers/mp3Encoder.worker.ts` | `T2.3` | — | 背景 MP3 編碼 Worker |
| `src/features/audio/engine/audioExportEngine.ts` | `T2.4` | — | OfflineAudioContext 混音協調 |
| `src/features/audio/hooks/useAudioPlayback.ts` | `T4.1` | — | 播放控制與快捷鍵 |
| `src/features/audio/components/AudioTopBar.tsx` | `T4.1` | — | 頂部控制列與 VU 表 |
| `src/features/audio/components/AudioTransportBar.tsx` | `T4.1` | — | 播放運輸列與效能警訊 |
| `src/features/audio/hooks/useWaveformDrag.ts` | `T4.2` | — | 時間軸與波形手勢 |
| `src/features/audio/components/AudioTrackHeader.tsx` | `T4.2` | — | 音軌 Mute/Solo/Pan/EQ 控制頭 |
| `src/features/audio/components/WaveformClipView.tsx` | `T4.2` | — | 虛擬化波形渲染元件 |
| `src/features/audio/components/AudioMultiTrackTimeline.tsx` | `T4.2` | — | 12 軌多軌時間軸舞台 |
| `src/features/audio/components/AudioInspectorDock.tsx` | `T4.3` | — | 片段與 EQ 細調面板 |
| `src/features/audio/components/AudioExportModal.tsx` | `T4.3` | — | WAV/MP3 匯出與配樂直通車彈窗 |
| `src/features/audio/components/AudioStudioPage.tsx` | `T4.4` | — | 音樂剪輯主容器 |
| `src/features/audio/index.ts` | `T4.4` | — | 模組唯一公開匯出 |
