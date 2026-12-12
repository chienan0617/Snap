# CA Studio — Studio Hub & Video Editor Implementation Tasks (`TASKS.md`)

## 1. Execution Rules & Parallelization Legend

- 核取方塊狀態：`- [ ]` Pending、`- [/]` In Progress、`- [x]` Verified Done。
- 並行標記：
  - `[SEQUENTIAL]`：具下游依賴或觸及共用檔案，必須單獨循序執行。
  - `[PARALLEL-SAFE: Group X]`：檔案完全不重疊，可派發平行 Subagent 同步實作。
- **強制規則**：Phase N 尚未通過 `docs/dev-plan/VERIFICATION.md` 對應 Gate（Exit Code `0`）前，禁止開始 Phase N+1。

## 2. Phase Overview & Dependency Graph

```mermaid
flowchart LR
    P0["Phase 0: Repo Audit & Dependencies"] --> P1["Phase 1: Hub Storage & Video Core Math"]
    P1 --> P2["Phase 2: Media OPFS, Playback & Export Engines"]
    P1 --> P3["Phase 3: Studio Hub UI & Workspace Shell"]
    P2 --> P4["Phase 4: Video Studio UI & Shared Integrations"]
    P3 --> P4
    P4 --> P5["Phase 5: Automated & Dual-Viewport Browser QA"]
```

| Phase | Name | Goal | Task IDs | Parallel Subagent Groups | Phase Gate |
| --- | --- | --- | --- | --- | --- |
| Phase 0 | Repo Audit & Contracts | 盤點現有 CA Studio 結構、安裝 `mp4-muxer` 並建立核心型別與常數 | `T0.1`, `T0.2`, `T0.3` | `Group A` (`T0.2`, `T0.3`) | `tsc --noEmit` 通過 |
| Phase 1 | Hub Storage & Timeline Math | 完成跨模式草稿 IndexedDB 儲存層、純時間軸數學引擎與兩個 Zustand Stores | `T1.1`, `T1.2`, `T1.3`, `T1.4` | `Group B` (`T1.1`, `T1.2`) | `vitest run src/features/hub src/features/video` 通過 |
| Phase 2 | OPFS Media, Playback & Export | 完成 OPFS 大檔管理、同步播放合成器（含調色與浮水印）與 WebCodecs/MediaRecorder 匯出引擎 | `T2.1`, `T2.2`, `T2.3` | None (Sequential) | `tsc --noEmit` + `videoExportEngine.test.ts` 通過 |
| Phase 3 | Studio Hub UI & Workspace Shell | 改版主畫面為毛玻璃 Studio Hub，完成近期專案卡片並無痛包裝既有修圖工作區 | `T3.1`, `T3.2`, `T3.3` | `Group C` (`T3.1`, `T3.2`) | `tsc --noEmit && npm run lint && npm run build` 通過 |
| Phase 4 | Video Studio UI & Integrations | 建置完整響應式影片剪輯介面、手勢時間軸、配樂、字貼覆蓋、15 項調色串接與匯出彈窗 | `T4.1`, `T4.2`, `T4.3`, `T4.4`, `T4.5` | `Group D` (`T4.1`, `T4.2`, `T4.3`) | `tsc --noEmit && npm run lint && npm run build` 通過 |
| Phase 5 | QA & Browser Verification | 執行完整單元測試與 Antigravity Browser 雙端 8 條 User Journeys 驗收 | `T5.1`, `T5.2` | None (Sequential) | `VERIFICATION.md` 全數通過 |

---

## 3. Detailed Phase & Atomic Task Breakdown

### Phase 0: Repo Audit & Core Contracts

#### - [x] `T0.1`: 盤點既有 CA Studio 專案結構並安裝 `mp4-muxer`

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `None`
- **Files**:
  - `MODIFY`: `package.json`（新增唯一核准套件 `mp4-muxer`）
- **Contracts Referenced**: `AGENTS.md` Section 2 (`mp4-muxer`), `ARCHITECTURE.md` Section 7.1.
- **Signatures to Implement**:
  - N/A（依賴安裝與 repo 盤點）
- **Step-by-Step Implementation Logic**:
  1. 盤點既有 CA Studio 入口檔（`src/App.tsx` 等）、修圖主編輯器元件、`CA_logo` 路徑、既有濾鏡／調色模組與貼圖庫匯出介面。
  2. 執行 `npm install mp4-muxer` 安裝純 JS MP4 封裝庫並驗證無 peer dependency 衝突。
- **Edge Cases & Error Handling**:
  - 若專案已安裝 `mp4-muxer` 則沿用現有相容版本不重複安裝。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run build` 退出碼為 `0`，且 `package.json` 包含 `mp4-muxer`。

#### - [x] `T0.2`: 建立 Studio Hub 專案草稿型別契約

- **Concurrency**: `[PARALLEL-SAFE: Group A]`
- **Depends On**: `T0.1`
- **Files**:
  - `CREATE`: `src/features/hub/types/project.types.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.2 (`ProjectKind`, `StudioProjectMeta`, `StudioProjectRecord`).
- **Signatures to Implement**:
  - Export `ProjectKind`, `StudioProjectMeta`, `StudioProjectRecord` verbatim.
- **Step-by-Step Implementation Logic**:
  1. 定義修圖與剪片共用的 `StudioProjectMeta` 與 `StudioProjectRecord` 介面。
  2. 加上 `schemaVersion: 1` 以便未來平滑升級。
- **Edge Cases & Error Handling**:
  - 確保 `durationMs` 對修圖專案嚴格為 `null`，避免首頁誤顯示 `00:00` 時長徽章。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit` 退出碼為 `0`。

#### - [x] `T0.3`: 建立影片剪輯核心型別與護欄常數

- **Concurrency**: `[PARALLEL-SAFE: Group A]`
- **Depends On**: `T0.1`
- **Files**:
  - `CREATE`: `src/features/video/types/video.types.ts`
  - `CREATE`: `src/features/video/constants/videoConfig.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.2 & Section 5.1–5.2 (`VideoClip`, `AudioTrackClip`, `TimelineOverlayItem`, `PipClipReserved`, `VideoProjectPayload`, `VideoExportOptions`, `BuiltinBgmItem`).
- **Signatures to Implement**:
  - Export all video domain types and `MAX_PROJECT_DURATION_MS = 600_000`, `MAX_SINGLE_FILE_BYTES = 524_288_000`, `ASPECT_RATIO_DIMENSIONS`, `SPEED_PRESETS`, `BUILTIN_BGM_CATALOG`.
- **Step-by-Step Implementation Logic**:
  1. 於 `video.types.ts` 完整定義主影片軌、BGM 軌、覆蓋層、匯出選項、錯誤碼，以及預留的 `TransitionSpec`、`KeyframeTrack` 與 `PipClipReserved`。
  2. 於 `videoConfig.ts` 定義 `720p` 與 `1080p` 在 `9:16`、`16:9`、`4:5`、`1:1` 下的偶數像素寬高對照表（確保 H.264 編碼器必為偶數長寬）。
- **Edge Cases & Error Handling**:
  - 所有匯出畫布寬高必須為 2 的倍數（甚至 16 的倍數），避免 `VideoEncoder` 拒絕奇數解析度。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit` 退出碼為 `0`，且所有比例解析度寬高皆為偶數。

---

### Phase 1: Hub Storage & Video Core Math

#### - [x] `T1.1`: 實作跨模式專案草稿儲存層與單元測試

- **Concurrency**: `[PARALLEL-SAFE: Group B]`
- **Depends On**: `T0.2`
- **Files**:
  - `CREATE`: `src/features/hub/storage/projectRepository.ts`
  - `CREATE`: `src/features/hub/__tests__/projectRepository.test.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.1 (`ca_studio_projects_db`).
- **Signatures to Implement**:
  - `export interface ProjectRepository { listRecent(): Promise<StudioProjectMeta[]>; getById(id: string): Promise<StudioProjectRecord | null>; upsert(record: StudioProjectRecord): Promise<void>; remove(id: string): Promise<void>; }`
  - `export function createProjectRepository(): ProjectRepository`
- **Step-by-Step Implementation Logic**:
  1. 開啟 IndexedDB `ca_studio_projects_db` v1（`projects` store + `by_updatedAt` 索引）；若 IndexedDB 不可用則安全降級至記憶體暫存並回報狀態。
  2. `listRecent()` 僅回傳 `StudioProjectMeta`（不含龐大 `payload`）並依 `updatedAt` 降序排列，加快 Studio Hub 首頁啟動。
  3. 撰寫單元測試覆蓋新增、更新時間排序、依 ID 讀取與刪除。
- **Edge Cases & Error Handling**:
  - 讀取到缺漏欄位或損壞紀錄時略過該筆而不讓整個首頁崩潰。
- **Done Gate (Observable Verification)**:
  - `npx vitest run src/features/hub/__tests__/projectRepository.test.ts` 全數通過。

#### - [x] `T1.2`: 實作純函數時間軸數學引擎與單元測試

- **Concurrency**: `[PARALLEL-SAFE: Group B]`
- **Depends On**: `T0.3`
- **Files**:
  - `CREATE`: `src/features/video/engine/timelineMath.ts`
  - `CREATE`: `src/features/video/__tests__/timelineMath.test.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 6 (`timelineMath.ts` signatures).
- **Signatures to Implement**:
  - Export `getClipEffectiveDurationMs`, `recalculateClipOffsets`, `computeTotalDurationMs`, `splitClipAtTime`, `trimClip`, `reorderClips`, `getActiveClipAtTime`, `getActiveOverlaysAtTime`, `validateTimelineDuration`.
- **Step-by-Step Implementation Logic**:
  1. 實作 `getClipEffectiveDurationMs` 精準計算變速後有效時長，並以 `recalculateClipOffsets` 確保多段影片首尾相接零縫隙。
  2. `splitClipAtTime` 將播放頭時間反算回原始來源時間點（考量 `speed`），產生左右兩段新 `VideoClip`（右段產生新 UUID）並重算全部偏移。
  3. `trimClip` 強制檢查 `nextTrimEndMs - nextTrimStartMs >= 200 * speed` 且不超出 `sourceDurationMs`。
  4. `validateTimelineDuration` 檢查總時長 `<= 600_000 ms`，超限回傳 `DURATION_EXCEEDED`。
  5. 撰寫完整單元測試覆蓋變速分割、邊界 Trim、拖曳排序與 10 分鐘上限阻擋。
- **Edge Cases & Error Handling**:
  - 播放頭位於片段起點或終點 100ms 內呼叫 `splitClipAtTime` 時回傳安全錯誤而非產生 0ms 幽靈片段。
- **Done Gate (Observable Verification)**:
  - `npx vitest run src/features/video/__tests__/timelineMath.test.ts` 全數通過。

#### - [x] `T1.3`: 實作 Studio Hub 全域狀態 Store

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T1.1`
- **Files**:
  - `CREATE`: `src/features/hub/store/useHubStore.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.3 (`useHubStore`).
- **Signatures to Implement**:
  - `export const useHubStore: UseBoundStore<StoreApi<HubStoreState & HubStoreActions>>`
- **Step-by-Step Implementation Logic**:
  1. 管理 `activeWorkspace`（預設 `'hub'`）、`activeProjectId`、`recentProjects` 與 `autoSaveStatus`。
  2. 提供 `loadRecentProjects()`, `createNewProject(kind)`, `openProject(id, kind)`, `returnToHub()`, `deleteProject(id)`（刪除時同步清理該專案的 OPFS 媒體檔）。
- **Edge Cases & Error Handling**:
  - 刪除正在開啟的專案時自動重置 `activeProjectId` 為 `null` 並回到 `'hub'`。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit` 退出碼為 `0`。

#### - [x] `T1.4`: 實作 Video Studio Zustand 狀態與 Undo/Redo 測試

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T1.2`, `T1.3`
- **Files**:
  - `CREATE`: `src/features/video/store/useVideoStore.ts`
  - `CREATE`: `src/features/video/__tests__/useVideoStore.test.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.3 (`useVideoStore`).
- **Signatures to Implement**:
  - `export const useVideoStore: UseBoundStore<StoreApi<VideoStoreState & VideoStoreActions>>`
- **Step-by-Step Implementation Logic**:
  1. 實作 `initProject`, `addVideoClip`, `removeClip`, `splitSelectedClip`, `trimClipAction`, `reorderClipsAction`, `setClipSpeed`, `setClipAudio`, `addAudioClip`, `removeAudioClip`, `addOverlay`, `updateOverlay`, `removeOverlay`, `setAdjustments`, `setStyleFilter`, `setAspectRatio`, `undo`, `redo`。
  2. 所有結構變更操作前深拷貝 `payload` 推入 `undoStack`（上限 50 步）並清空 `redoStack`，同時排程 `800ms` 防抖動自動儲存至 `ProjectRepository`。
  3. 撰寫單元測試驗證 Split -> Undo -> Redo、變速超過 10 分鐘上限拒絕、以及疊加層時間區間更新。
- **Edge Cases & Error Handling**:
  - 刪除最後一段影片時自動將 `currentTimeMs` 歸零並停止播放。
- **Done Gate (Observable Verification)**:
  - `npx vitest run src/features/video/__tests__/useVideoStore.test.ts` 全數通過。

---

### Phase 2: OPFS Media, Playback & Export Engines

#### - [x] `T2.1`: 實作 OPFS 大檔媒體儲存與縮圖抽取引擎

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T0.3`
- **Files**:
  - `CREATE`: `src/features/video/engine/mediaStorage.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 4.1 & Section 6 (`MediaStorageService`).
- **Signatures to Implement**:
  - `export function createMediaStorage(): MediaStorageService`
- **Step-by-Step Implementation Logic**:
  1. `saveMediaFile` 先檢查 `file.size <= MAX_SINGLE_FILE_BYTES`（500MB），超限立即回傳 `FILE_TOO_LARGE`。
  2. 偵測 `navigator.storage?.getDirectory`：可用時串流寫入 OPFS `ca_studio_media/<projectId>/<assetId>.bin`；不可用時降級存入 IndexedDB `media_blobs_fallback`。
  3. `extractVideoMetadata` 使用離屏 `<video preload="metadata">` 讀取真實寬高與時長，完成後立即清除 `src` 釋放資源。
  4. `extractThumbnailsStrip` 均勻取樣最多 8 張縮圖繪製於 `120px` 寬離屏 canvas 轉 JPEG DataURL（低記憶體開銷）。
- **Edge Cases & Error Handling**:
  - 捕捉 `QuotaExceededError` 轉為 `OPFS_QUOTA_EXCEEDED`；`video.onerror` 轉為 `UNSUPPORTED_CODEC`。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T2.2`: 實作多片段同步播放與 WebGL2 合成引擎

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T1.2`, `T2.1`
- **Files**:
  - `CREATE`: `src/features/video/engine/videoPlaybackEngine.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 2.1 (`ADR-005`) & Section 6 (`VideoPlaybackEngine`).
- **Signatures to Implement**:
  - `export class VideoPlaybackEngine`
- **Step-by-Step Implementation Logic**:
  1. 維護片段對應的離屏 `<video>` 池與 BGM `<audio>` 元素，搭配 Web Audio `GainNode` 獨立控制原音與背景音樂音量及靜音。
  2. `compositeFrameAt(targetCanvas, timeMs, payload)` 嚴格執行四層合成管線：
     - 步驟 1：依 `aspectRatio` 以 `contain` 或智慧毛玻璃模糊背景繪製當前活動 `VideoClip` 畫面。
     - 步驟 2：呼叫共用 `src/features/adjustment` WebGL2 管線與既有風格濾鏡處理該幀。
     - 步驟 3：繪製當前 `timeMs` 區間內所有活動 `TimelineOverlayItem`（文字與貼圖）。
     - 步驟 4：若 `payload.watermarkEnabled === true`，於右下角繪製半透明 `CA_logo` 品牌微浮水印。
  3. `dispose()` 暫停所有媒體元素、關閉 `AudioContext`、呼叫 `URL.revokeObjectURL` 與釋放 WebGL 資源。
- **Edge Cases & Error Handling**:
  - 切換片段瞬間預載下一段 `VideoClip` 避免畫面黑閃；若 `adjustments` 全為預設值直接跳過 WebGL pass 節省電力。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T2.3`: 實作 WebCodecs + `mp4-muxer` 匯出引擎與 `MediaRecorder` 降級

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T2.2`
- **Files**:
  - `CREATE`: `src/features/video/engine/videoExportEngine.ts`
  - `CREATE`: `src/features/video/__tests__/videoExportEngine.test.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 2.2–2.3, Section 5.2–5.3 (`VideoExportEngine`).
- **Signatures to Implement**:
  - `export class VideoExportEngine`
- **Step-by-Step Implementation Logic**:
  1. 驗證總時長 `> 0 && <= 600_000 ms`，計算目標偶數像素解析度（`720p` 或 `1080p` 搭配 `aspectRatio`）。
  2. **音訊混音階段**：使用 `OfflineAudioContext` 將所有未靜音 `VideoClip` 原音（依 `trim/speed/volume`）與 `AudioTrackClip` BGM 混成單一立體聲 `AudioBuffer`。
  3. **WebCodecs 主路徑**：初始化 `mp4-muxer`（支援 `showSaveFilePicker` 時採 `FileSystemWritableFileStreamTarget` 串流寫盤，否則採 `ArrayBufferTarget`）、`VideoEncoder`（H.264 `avc1.4d002a`）與 `AudioEncoder`（AAC `mp4a.40.2`）；逐幀步進 `dt = 1000 / fps`，於迴圈內檢查 `signal.aborted` 與背壓等待 `encoder.encodeQueueSize <= 5`，繪製後建立 `VideoFrame` 並於 `finally` 立即 `frame.close()`。
  4. **自動降級路徑**：若 `VideoEncoder` 不存在或設定不支援，切換至 `MediaRecorder` 錄製 `canvas.captureStream(fps)` ＋ Web Audio `MediaStreamDestination`，輸出 `.mp4` 或 `.webm`。
  5. 撰寫單元測試涵蓋空專案拒絕、超過 10 分鐘拒絕、AbortSignal 取消、以及 `VideoEncoder` 缺席時正確觸發降級路徑判定。
- **Edge Cases & Error Handling**:
  - 任意步驟拋出錯誤或取消時，於 `finally` 強制關閉 `VideoEncoder`、`AudioEncoder` 與離屏畫布，絕不洩漏。
- **Done Gate (Observable Verification)**:
  - `npx vitest run src/features/video/__tests__/videoExportEngine.test.ts` 全數通過且 `npx tsc --noEmit` 退出碼為 `0`。

---

### Phase 3: Studio Hub UI & Workspace Shell

#### - [x] `T3.1`: 實作近期專案卡片元件

- **Concurrency**: `[PARALLEL-SAFE: Group C]`
- **Depends On**: `T1.3`
- **Files**:
  - `CREATE`: `src/features/hub/components/RecentProjectCard.tsx`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 7.2.
- **Signatures to Implement**:
  - `export function RecentProjectCard(props: { project: StudioProjectMeta; onOpen: () => void; onDelete: () => void }): JSX.Element`
- **Step-by-Step Implementation Logic**:
  1. 毛玻璃卡片呈現縮圖預覽（無縮圖時顯示品牌漸層佔位）、左上角類型徽章（「照片」／「影片」）、右下角影片時長（`MM:SS`）、標題與相對更新時間。
  2. 右上角提供刪除按鈕（點擊後切換二次確認防止誤刪）。
- **Edge Cases & Error Handling**:
  - 過長專案標題以 `truncate` 處理不撐破卡片版面。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T3.2`: 實作 Studio Hub 毛玻璃入口首頁

- **Concurrency**: `[PARALLEL-SAFE: Group C]`
- **Depends On**: `T1.3`, `T3.1`
- **Files**:
  - `CREATE`: `src/features/hub/components/StudioHubPage.tsx`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 7.1–7.2.
- **Signatures to Implement**:
  - `export function StudioHubPage(): JSX.Element`
- **Step-by-Step Implementation Logic**:
  1. 頂部呈現 CA Studio `CA_logo` 與品牌標題；主視覺區塊放置兩張高質感毛玻璃大卡片：「**修圖工作室**（照片調色、AI 去背貼圖與社群排版）」與「**影片剪輯**（多段剪輯、配樂混音、調色與 MP4 匯出）」。
  2. 下方呈現「**近期專案**」區塊（自動呼叫 `loadRecentProjects()`），支援依「全部／照片／影片」快速篩選；無專案時顯示清爽空狀態引導。
- **Edge Cases & Error Handling**:
  - 行動端（`390x844`）改為單欄大卡片＋雙欄近期專案，無水平溢位捲軸。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T3.3`: 實作頂層 WorkspaceShell 並接管主畫面入口

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T3.2`
- **Files**:
  - `CREATE`: `src/features/hub/components/WorkspaceShell.tsx`
  - `CREATE`: `src/features/hub/index.ts`
  - `MODIFY`: *(依 `T0.1` 盤點結果修改 `src/App.tsx` 與既有修圖主畫面，加上「返回首頁」按鈕與草稿自動保存掛鉤)*
- **Contracts Referenced**: `ARCHITECTURE.md` Section 7.1 (`WorkspaceShell`).
- **Signatures to Implement**:
  - `export function WorkspaceShell(): JSX.Element`
- **Step-by-Step Implementation Logic**:
  1. 依 `useHubStore.activeWorkspace` 切換渲染 `StudioHubPage`、既有修圖工作室或懶載入（`React.lazy`）的 `VideoStudioPage`（確保首頁與純修圖路徑零剪片程式碼開銷）。
  2. 於既有修圖工作室頂部加入極簡毛玻璃「首頁」返回按鈕，返回前自動寫入近期專案縮圖與草稿。
- **Edge Cases & Error Handling**:
  - 既有修圖功能（濾鏡、貼圖、AI 去背、調色與匯出）全數維持原本運作不受任何破壞。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint && npm run build` 退出碼為 `0`。

---

### Phase 4: Video Studio UI & Integrations

#### - [x] `T4.1`: 實作影片頂部控制列與預覽舞台

- **Concurrency**: `[PARALLEL-SAFE: Group D]`
- **Depends On**: `T1.4`, `T2.2`
- **Files**:
  - `CREATE`: `src/features/video/hooks/useVideoPlayback.ts`
  - `CREATE`: `src/features/video/components/VideoTopBar.tsx`
  - `CREATE`: `src/features/video/components/VideoPreviewStage.tsx`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 7.2.
- **Signatures to Implement**:
  - `export function VideoTopBar(props: { onBackToHub: () => void; onOpenExport: () => void }): JSX.Element`
  - `export function VideoPreviewStage(props: { engineRef: MutableRefObject<VideoPlaybackEngine | null> }): JSX.Element`
- **Step-by-Step Implementation Logic**:
  1. `VideoTopBar`：左側返回首頁＋自動儲存狀態燈；中央比例切換膠囊（`9:16` / `16:9` / `4:5` / `1:1`）；右側 Undo／Redo 與「匯出」高亮按鈕。
  2. `VideoPreviewStage`：依比例渲染置中預覽 `<canvas>`、疊加文字／貼圖可拖曳控制框、下方放置播放／暫停按鈕與目前時間／總時長讀數（`MM:SS.d / MM:SS.d`）。
  3. `useVideoPlayback` 綁定空白鍵播放／暫停與左右方向鍵微調 1 幀。
- **Edge Cases & Error Handling**:
  - 專案尚無任何影片片段時，預覽區顯示大型毛玻璃拖放匯入區（支援多選影片檔）。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T4.2`: 實作觸控友善多軌時間軸與拖曳手勢

- **Concurrency**: `[PARALLEL-SAFE: Group D]`
- **Depends On**: `T1.4`
- **Files**:
  - `CREATE`: `src/features/video/hooks/useTimelineDrag.ts`
  - `CREATE`: `src/features/video/components/VideoTimeline.tsx`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 6 (`timelineMath.ts`), Section 7.2.
- **Signatures to Implement**:
  - `export function VideoTimeline(props: { onSeek: (timeMs: number) => void }): JSX.Element`
- **Step-by-Step Implementation Logic**:
  1. 上方渲染動態時間刻度尺與中央／可拖曳紅色毛玻璃播放頭（Playhead）及縮放滑桿（Zoom In/Out）。
  2. 依序渲染三條水平軌道：**主影片軌**（顯示縮圖條、左右 Trim 拖曳把手、倍速徽章與拖曳重排按鈕）、**文字／貼圖覆蓋軌**（可拖曳顯示區間起訖）、**背景音樂軌**（顯示音訊檔名與音量狀態）。
  3. `useTimelineDrag` 採用 Pointer Events 統一支援滑鼠與手機觸控，並加上 `touch-action: pan-x` 避免手勢衝突。
- **Edge Cases & Error Handling**:
  - 拖曳 Trim 把手超出素材原始長度或小於 200ms 時立即鎖住邊界，不產生負時長。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T4.3`: 實作毛玻璃剪輯工具列與匯出設定彈窗

- **Concurrency**: `[PARALLEL-SAFE: Group D]`
- **Depends On**: `T1.4`, `T2.3`
- **Files**:
  - `CREATE`: `src/features/video/components/VideoToolDock.tsx`
  - `CREATE`: `src/features/video/components/VideoExportModal.tsx`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 5.2 (`VideoExportOptions`).
- **Signatures to Implement**:
  - `export function VideoToolDock(props: { onImportVideo: (files: FileList) => void; onImportAudio: (file: File) => void; onOpenAdjust: () => void }): JSX.Element`
  - `export function VideoExportModal(props: { isOpen: boolean; onClose: () => void }): JSX.Element | null`
- **Step-by-Step Implementation Logic**:
  1. `VideoToolDock`：提供「新增片段」、「分割（Split）」、「變速（0.25x–4x）」、「音量／靜音」、「配樂（本地匯入＋預留內建清單分頁）」、「文字／貼圖（複用既有樣式與去背貼圖）」、「調色與濾鏡」與「刪除」功能面板。
  2. `VideoExportModal`：提供 `720p / 1080p`、`30fps / 60fps`、預估檔案大小提示、品牌浮水印預留狀態、匯出進度條（階段：`音訊混音 -> 影片編碼 -> 封裝輸出`）、取消按鈕與完成後下載／行動端 Web Share 按鈕。
- **Edge Cases & Error Handling**:
  - 超過 3 分鐘或大型檔案匯出前於彈窗顯示「匯出期間請保持視窗開啟」提示。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T4.4`: 組裝 VideoStudioPage 並串接 15 項調色與既有貼圖庫

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T4.1`, `T4.2`, `T4.3`
- **Files**:
  - `CREATE`: `src/features/video/components/VideoStudioPage.tsx`
  - `CREATE`: `src/features/video/index.ts`
- **Contracts Referenced**: `ARCHITECTURE.md` Section 2.1, Section 7.2.
- **Signatures to Implement**:
  - `export function VideoStudioPage(props: { projectId: string }): JSX.Element`
- **Step-by-Step Implementation Logic**:
  1. 掛載 `VideoTopBar`、`VideoPreviewStage`、`VideoTimeline`、`VideoToolDock` 與 `VideoExportModal`，並管理 `VideoPlaybackEngine` 與 `MediaStorage` 生命週期。
  2. 串接 15 項調色面板（以目前播放頭畫面為預覽底圖，調整後寫回 `useVideoStore.payload.adjustments`）與既有 CA Studio 貼圖／文字樣式。
  3. 卸載或返回 Studio Hub 時確實呼叫 `playbackEngine.dispose()` 並觸發最後一次草稿保存與縮圖更新。
- **Edge Cases & Error Handling**:
  - 若開啟舊草稿時某段 OPFS 媒體檔已遺失，顯示友善缺失提示而非白屏崩潰。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint` 退出碼為 `0`。

#### - [x] `T4.5`: 完成 WorkspaceShell 懶載入串接與全專案建置驗證

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T3.3`, `T4.4`
- **Files**:
  - `MODIFY`: `src/features/hub/components/WorkspaceShell.tsx`（掛載 `React.lazy(() => import('../../video'))`）
- **Contracts Referenced**: `ARCHITECTURE.md` Section 7.1.
- **Signatures to Implement**:
  - Connect lazy `VideoStudioPage` with glassmorphism `<Suspense>` fallback inside `WorkspaceShell`.
- **Step-by-Step Implementation Logic**:
  1. 將 `VideoStudioPage` 透過 `React.lazy` 串接至 `WorkspaceShell`，驗證 Vite 打包正確拆分獨立 chunk。
  2. 驗證從 Studio Hub 點擊「修圖」與「剪片」以及由「近期專案」重新開啟皆運作無礙。
- **Edge Cases & Error Handling**:
  - 確保切換工作區時先完成狀態清理再掛載新工作區，避免兩個 WebGL Context 同時佔用行動端資源。
- **Done Gate (Observable Verification)**:
  - `npx tsc --noEmit && npm run lint && npm run build` 全數退出碼為 `0`。

---

### Phase 5: Automated & Dual-Viewport Browser QA

#### - [x] `T5.1`: 執行全套單元測試與建置回歸檢查

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T4.5`
- **Files**:
  - `MODIFY`: `src/features/hub/__tests__/*.test.ts`, `src/features/video/__tests__/*.test.ts`（補強回歸測試）
- **Contracts Referenced**: `VERIFICATION.md` Section 2 & Section 5.
- **Signatures to Implement**:
  - N/A（測試驗證）
- **Step-by-Step Implementation Logic**:
  1. 執行 `npx tsc --noEmit && npm run lint && npx vitest run src/features/hub src/features/video && npm run build`。
  2. 檢查 Vite 產出 bundle，確認 `VideoStudioPage` 與 `mp4-muxer` 正確拆分至懶載入 chunk。
- **Edge Cases & Error Handling**:
  - 零警告、零未清理資源。
- **Done Gate (Observable Verification)**:
  - 全套 Terminal 指令退出碼為 `0`。

#### - [ ] `T5.2`: 執行 Antigravity Browser 雙端視覺與端對端剪輯驗收

- **Concurrency**: `[SEQUENTIAL]`
- **Depends On**: `T5.1`
- **Files**:
  - *(僅驗收；若發現視覺或互動缺陷則修正後重跑 Gate)*
- **Contracts Referenced**: `VERIFICATION.md` Section 4.
- **Signatures to Implement**:
  - N/A（瀏覽器實機驗收）
- **Step-by-Step Implementation Logic**:
  1. 啟動 `npm run dev`，依序於 `1440x900`、`768x1024` 與 `390x844` 視口驗證 `VERIFICATION.md` Section 4 全部 8 條 User Journeys。
  2. 驗證匯出之 MP4 可正常播放、聲音同步、調色與文字貼圖生效且右下角附帶品牌微浮水印。
- **Edge Cases & Error Handling**:
  - 確認瀏覽器 Console 零錯誤、零未關閉 `VideoFrame` 垃圾回收警告。
- **Done Gate (Observable Verification)**:
  - `VERIFICATION.md` Section 4 全部 8 條 Journey 皆通過並保存截圖紀錄。

---

## 4. File-to-Task Coverage Matrix

| File Path | Creating Task | Modifying Tasks | Notes |
| --- | --- | --- | --- |
| `package.json` | *(Existing)* | `T0.1` | 僅新增 `mp4-muxer` |
| `src/features/hub/types/project.types.ts` | `T0.2` | — | 跨模式草稿型別 |
| `src/features/hub/storage/projectRepository.ts` | `T1.1` | — | IndexedDB 草稿庫 |
| `src/features/hub/__tests__/projectRepository.test.ts` | `T1.1` | `T5.1` | 草稿庫單元測試 |
| `src/features/hub/store/useHubStore.ts` | `T1.3` | — | 全域視圖與近期專案 Store |
| `src/features/hub/components/RecentProjectCard.tsx` | `T3.1` | — | 近期專案卡片 |
| `src/features/hub/components/StudioHubPage.tsx` | `T3.2` | — | 毛玻璃入口首頁 |
| `src/features/hub/components/WorkspaceShell.tsx` | `T3.3` | `T4.5` | 頂層工作區切換器（循序修改） |
| `src/features/hub/index.ts` | `T3.3` | — | Hub 公開入口 |
| `src/features/video/types/video.types.ts` | `T0.3` | — | 影片剪輯與預留擴充型別 |
| `src/features/video/constants/videoConfig.ts` | `T0.3` | — | 護欄常數與偶數解析度表 |
| `src/features/video/engine/timelineMath.ts` | `T1.2` | — | 純時間軸數學引擎 |
| `src/features/video/__tests__/timelineMath.test.ts` | `T1.2` | `T5.1` | 時間軸單元測試 |
| `src/features/video/store/useVideoStore.ts` | `T1.4` | — | 剪輯狀態與 Undo/Redo |
| `src/features/video/__tests__/useVideoStore.test.ts` | `T1.4` | `T5.1` | 狀態機單元測試 |
| `src/features/video/engine/mediaStorage.ts` | `T2.1` | — | OPFS 大檔儲存與縮圖抽取 |
| `src/features/video/engine/videoPlaybackEngine.ts` | `T2.2` | — | 同步播放與 4 層合成器 |
| `src/features/video/engine/videoExportEngine.ts` | `T2.3` | — | WebCodecs + mp4-muxer / MediaRecorder |
| `src/features/video/__tests__/videoExportEngine.test.ts` | `T2.3` | `T5.1` | 匯出驗證與降級測試 |
| `src/features/video/hooks/useVideoPlayback.ts` | `T4.1` | — | 播放生命週期與快捷鍵 |
| `src/features/video/components/VideoTopBar.tsx` | `T4.1` | — | 頂部控制列 |
| `src/features/video/components/VideoPreviewStage.tsx` | `T4.1` | — | 預覽畫布與覆蓋層拖曳 |
| `src/features/video/hooks/useTimelineDrag.ts` | `T4.2` | — | 時間軸觸控／滑鼠手勢 |
| `src/features/video/components/VideoTimeline.tsx` | `T4.2` | — | 多軌時間軸元件 |
| `src/features/video/components/VideoToolDock.tsx` | `T4.3` | — | 工具列與屬性面板 |
| `src/features/video/components/VideoExportModal.tsx` | `T4.3` | — | 匯出設定與進度彈窗 |
| `src/features/video/components/VideoStudioPage.tsx` | `T4.4` | — | 影片工作區主容器 |
| `src/features/video/index.ts` | `T4.4` | — | Video 公開入口 |
| *(既有 `src/App.tsx` 與修圖頂部導覽)* | *(Existing)* | `T3.3` | 單一循序整合點 |
