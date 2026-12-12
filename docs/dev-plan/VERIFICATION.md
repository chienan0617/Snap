# CA Studio — Studio Hub & Video Editor Verification Gates (`VERIFICATION.md`)

## 1. Verification Philosophy & Hard Stop Rules

- 任何任務或 Phase 在對應自動化指令退出碼未達 `0` 或 Browser 視覺驗收未符預期前，皆不得標記完成。
- 驗證失敗時必須修復根因並重跑該 Phase 完整 Gate；嚴禁透過 `any`、`@ts-ignore`、`eslint-disable` 或跳過測試的方式規避檢查。

## 2. Executable Terminal Verification Suite

| Tier | Command | Expected Output / Exit Criteria | When to Run |
| --- | --- | --- | --- |
| Typecheck | `npx tsc --noEmit` | 零型別錯誤，Exit Code `0` | 每個 Task / Phase 結束後 |
| Lint | `npm run lint` | 零 ESLint Error，Exit Code `0` | Phase 2、3、4、5 結束後 |
| Unit Tests | `npx vitest run src/features/hub src/features/video` | 所有測試檔 100% 通過，0 failed，Exit Code `0` | Phase 1、2、5 結束後 |
| Production Build | `npm run build` | Vite 打包成功且 `VideoStudioPage` 拆分為獨立懶載入 chunk，Exit Code `0` | Phase 0、3、4、5 結束後 |

## 3. Phase-by-Phase Gate Matrix

| Phase | Required Commands | Required Artifacts / Observable Checks | Sign-Off Criteria |
| --- | --- | --- | --- |
| Phase 0 | `npx tsc --noEmit && npm run build` | `mp4-muxer` 安裝完成、Hub 與 Video 核心型別及偶數解析度表無誤 | Exit Code `0` |
| Phase 1 | `npx tsc --noEmit && npx vitest run src/features/hub src/features/video` | `projectRepository`, `timelineMath`, `useVideoStore` 測試全綠 | Exit Code `0` |
| Phase 2 | `npx tsc --noEmit && npm run lint && npx vitest run src/features/video/__tests__/videoExportEngine.test.ts` | OPFS 媒體管理、同步播放合成器與 WebCodecs/MediaRecorder 匯出引擎完成 | Exit Code `0` |
| Phase 3 | `npx tsc --noEmit && npm run lint && npm run build` | Studio Hub 首頁與既有修圖工作區無縫切換且既有修圖零回歸 | Exit Code `0` |
| Phase 4 | `npx tsc --noEmit && npm run lint && npm run build` | 完整影片剪輯介面、15 項調色與貼圖複用、匯出彈窗建置無誤 | Exit Code `0` |
| Phase 5 | 全套 Tier 指令 + Antigravity Browser 8 條 User Journeys | 雙端視口截圖、Console 零錯誤、MP4 匯出可播 | 100% 通過 |

## 4. Antigravity Browser UI & Visual Verification Checklist

- **Target Viewports**：Desktop (`1440x900`)、Tablet (`768x1024`)、Mobile (`390x844`)。
- **Console & Network Invariants**：
  - 全程零未捕捉 `console.error`、零未處理 Promise Rejection。
  - 零 `A VideoFrame was garbage collected without being closed` 警告。
  - 剪輯與匯出過程零未預期外部網路請求（100% 純本地運算）。

| Journey ID | User Flow Steps | Expected Visual & State Result | Screenshot Artifact |
| --- | --- | --- | --- |
| `UI-01` | 開啟 CA Studio 首頁，分別於 Desktop (`1440x900`) 與 Mobile (`390x844`) 檢視 Studio Hub | 顯示 CA Studio Logo、「修圖工作室」與「影片剪輯」毛玻璃主卡片及近期專案區，無水平捲軸溢位 | `ui-01-studio-hub.png` |
| `UI-02` | 從 Studio Hub 進入「修圖工作室」，匯入照片微調後點擊返回首頁 | 既有修圖功能（調色、貼圖、去背）正常運作；返回首頁後近期專案出現該照片縮圖草稿，點擊可續編 | `ui-02-photo-roundtrip.png` |
| `UI-03` | 從 Studio Hub 進入「影片剪輯」，匯入兩段測試短片並切換畫布比例（`9:16` -> `16:9` -> `1:1`） | 兩段影片無縫拼接於主時間軸並顯示縮圖條，預覽畫布依比例置中渲染不變形 | `ui-03-video-import-ratio.png` |
| `UI-04` | 拖曳播放頭至第一段中間點擊「分割」、調整片段頭尾 Trim、設定 `2x` 變速並調整兩段順序 | 時間軸總時長即時精準重算，按下播放順暢銜接；按下 Undo 可逐步驟還原 | `ui-04-timeline-edit-undo.png` |
| `UI-05` | 匯入本地 MP3 背景音樂並調整原音與配樂音量；新增文字與貼圖並於時間軸設定顯示區間（`1s–3s`） | 僅於 `1s–3s` 顯示文字與貼圖，播放時原音與 BGM 正確混音不破音 | `ui-05-bgm-and-overlays.png` |
| `UI-06` | 開啟調色與濾鏡面板調整曝光與色溫，確認預覽畫面即時變化 | 影片畫面即時套用 15 項 WebGL2 調色，上方文字、貼圖與右下角 `CA_logo` 品牌浮水印維持原色 | `ui-06-video-color-grade.png` |
| `UI-07` | 開啟匯出彈窗選擇 `720p / 30fps` 執行匯出並於中途測試取消，接著完整跑完一次匯出 | 取消後立即歸位無報錯；完整匯出進度平滑到達 100% 並產出可播放之 `.mp4`（含音軌、調色、貼圖與右下角浮水印） | `ui-07-video-export.png` |
| `UI-08` | 返回 Studio Hub 確認影片專案出現在「近期專案」，重整瀏覽器重新點開續編，最後測試刪除該專案 | 重整後時間軸與 OPFS 影片素材完整還原；刪除專案後卡片移除且無孤兒資料 | `ui-08-hub-persistence-delete.png` |

## 5. Edge-Case & Error-Handling Test Matrix

| Case ID | Category | Input / Trigger | Expected System Behavior | Verification Method |
| --- | --- | --- | --- | --- |
| `EC-01` | File Size Limit | 匯入超過 `500 MB` 的模擬大型檔案 | 阻擋匯入並回傳 `FILE_TOO_LARGE`，顯示明確中文提示不吃光記憶體 | Unit + Browser |
| `EC-02` | Duration Limit | 拼接或調慢變速使總時長超過 `10 分鐘（600,000 ms）` | 拒絕操作並回傳 `DURATION_EXCEEDED`，保留原時間軸狀態 | Unit (`timelineMath.test.ts`) |
| `EC-03` | Split Boundary | 播放頭位於片段起點或終點 `100 ms` 內按下 Split | 安全阻擋分割，不產生 0ms 損壞片段 | Unit (`timelineMath.test.ts`) |
| `EC-04` | Trim Clamp | 拖曳 Trim 把手使片段短於 `200 ms` 或超出原片長 | 自動夾限於合法邊界內 | Unit (`timelineMath.test.ts`) |
| `EC-05` | WebCodecs Fallback | 於停用 `window.VideoEncoder` 環境觸發匯出 | 自動切換 `MediaRecorder` 降級模式並標註「相容匯出模式」，正常輸出影片 | Unit + Browser |
| `EC-06` | Export Abort | 匯出進行至 40% 時點擊「取消匯出」 | 立即中止迴圈、釋放所有 `VideoFrame` 與 Encoder，UI 恢復可操作 | Unit + Browser (`UI-07`) |
| `EC-07` | OPFS Unavailable | 隱私瀏覽模式或無 OPFS 環境匯入影片 | 自動降級存入 IndexedDB `media_blobs_fallback`，專案讀寫正常 | Unit / Mock |
| `EC-08` | Odd Dimensions | 匯入奇數像素寬高影片（如 `1081x1921`）匯出 `1080p` | 匯出畫布強制對齊 `ASPECT_RATIO_DIMENSIONS` 偶數寬高，H.264 編碼零報錯 | Unit (`videoExportEngine.test.ts`) |
| `EC-09` | Empty Timeline Export | 尚未匯入任何影片即點擊匯出 | 匯出按鈕維持 disabled，引擎層亦防呆拒收空片段列表 | Unit + Browser |
| `EC-10` | Frame GC Leak | 匯出 15 秒 30fps（450 幀）影片 | Console 零 `VideoFrame was garbage collected without being closed` 警告 | Browser (`UI-07`) |

## 6. Pre-Release Sign-Off & Rollback Criteria

- **Pre-Release Sign-Off**：
  - `docs/dev-plan/TASKS.md` 所有任務均標記 `- [x]`。
  - Section 2 四層 Terminal 指令全數退出碼為 `0`。
  - Section 4 八條 Browser Journey 皆於 Desktop 與 Mobile 視口通過且 Console 零錯誤。
- **Rollback Criteria**：
  - 所有新功能嚴格隔離於 `src/features/hub/` 與 `src/features/video/`；若上線前在主畫面整合發現重大回歸，僅需還原 `src/App.tsx`（`T3.3`）即可 100% 回復純修圖主畫面，完全不影響既有修圖功能。
