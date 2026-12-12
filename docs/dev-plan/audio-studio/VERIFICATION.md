# CA Studio — Audio Studio Verification Gates (`VERIFICATION.md`)

## 1. Verification Philosophy & Hard Stop Rules

- 所有自動化檢查指令必須退出碼為 `0`，且 Browser 視覺與互動驗收全數通過，方可將任務或 Phase 標記完成。
- 驗證失敗時須定位根因並修復後重跑完整 Gate，禁止以 `any`、`@ts-ignore`、`eslint-disable` 或 `.skip` 規避錯誤。

## 2. Executable Terminal Verification Suite

| Tier | Command | Expected Output / Exit Criteria | When to Run |
| --- | --- | --- | --- |
| Typecheck | `npx tsc --noEmit` | 零型別錯誤，Exit Code `0` | 每個 Task / Phase 結束後 |
| Lint | `npm run lint` | 零 ESLint Error，Exit Code `0` | Phase 2、3、4、5 結束後 |
| Unit Tests | `npx vitest run src/features/audio src/features/hub` | 所有測試檔 100% 通過，0 failed，Exit Code `0` | Phase 1、3、5 結束後 |
| Production Build | `npm run build` | Vite 打包成功且 `AudioStudioPage` 與 `mp3Encoder.worker` 獨立拆 chunk，Exit Code `0` | Phase 0、3、4、5 結束後 |

## 3. Phase-by-Phase Gate Matrix

| Phase | Required Commands | Required Artifacts / Observable Checks | Sign-Off Criteria |
| --- | --- | --- | --- |
| Phase 0 | `npx tsc --noEmit && npm run build` | `@breezystack/lamejs` 安裝無衝突、音訊型別與 12 軌／30 分鐘常數就緒 | Exit Code `0` |
| Phase 1 | `npx tsc --noEmit && npx vitest run src/features/audio` | `audioTimelineMath`, `peaksCalculator`, `wavEncoder`, `useAudioStore` 測試全綠 | Exit Code `0` |
| Phase 2 | `npx tsc --noEmit && npm run lint` | OPFS 媒體池（含影片抽音）、共用 DSP 鏈、MP3 Worker 與離線混音完成 | Exit Code `0` |
| Phase 3 | `npx tsc --noEmit && npm run lint && npm run build` | Studio Hub 升級三主入口卡片、IndexedDB v2 升級無損、共用 BGM 庫就緒 | Exit Code `0` |
| Phase 4 | `npx tsc --noEmit && npm run lint && npm run build` | 完整多軌波形介面與匯出彈窗建置零錯誤 | Exit Code `0` |
| Phase 5 | 全套 Tier 指令 + Antigravity Browser 8 條 User Journeys | 雙端視口截圖、Console 零錯誤、WAV/MP3 可播且跨區配樂互通 | 100% 通過 |

## 4. Antigravity Browser UI & Visual Verification Checklist

- **Target Viewports**：Desktop (`1440x900`)、Tablet (`768x1024`)、Mobile (`390x844`)。
- **Console & Network Invariants**：
  - 全程零未捕捉 `console.error`、零未處理 Promise Rejection。
  - 零 `AudioContext` 資源洩漏或 Web Worker 異常終止錯誤。
  - 剪輯、抽音與匯出過程零未預期外部網路請求（100% 純本地端運算）。

| Journey ID | User Flow Steps | Expected Visual & State Result | Screenshot Artifact |
| --- | --- | --- | --- |
| `UI-01` | 開啟 CA Studio 首頁，分別於 Desktop (`1440x900`) 與 Mobile (`390x844`) 檢視 Studio Hub | 並列顯示「修圖工作室」、「影片剪輯」、「音樂剪輯」三張毛玻璃主卡片，近期專案篩選列含「音訊」，無水平溢位 | `ui-01-tri-mode-hub.png` |
| `UI-02` | 進入「音樂剪輯」，匯入一段 MP3 音檔與一段 MP4 影片檔（測試影片抽音）至不同音軌 | 兩軌皆正確繪製清晰波形；MP4 自動抽取音軌並顯示時長，無錯誤彈窗 | `ui-02-audio-and-video-extract.png` |
| `UI-03` | 縮放時間軸並捲動波形，於第一軌執行 Split、Trim、設定 Fade In/Out 1 秒、開啟 Normalize 並設定 `1.5x` 變速 | 波形即時呈現淡入淡出斜線與新長度，捲動維持流暢；Undo 可逐步還原所有操作 | `ui-03-waveform-edit-undo.png` |
| `UI-04` | 切換音軌 1 的 `Solo`、音軌 2 的 `Mute`，微調左右聲道 Pan 與 3 段 EQ（Low/Mid/High），按下播放 | 頂部 Master VU 表隨聲音即時跳動；Solo/Mute 邏輯與即時 EQ 參數無爆音生效 | `ui-04-mixer-eq-vu.png` |
| `UI-05` | 開啟匯出彈窗選擇「無損 WAV」完成匯出 | 快速產出合法 `.wav` 檔案下載，外部播放器可正常播放且與預覽混音一致 | `ui-05-export-wav.png` |
| `UI-06` | 開啟匯出彈窗選擇「MP3 (192kbps)」並勾選「同時存為 CA Studio 影片配樂」，先測中途取消再完整跑完一次 | 取消後 Worker 立即終止不卡住 UI；完整匯出進度平滑到達 100% 並產出 `.mp3` | `ui-06-export-mp3-bgm.png` |
| `UI-07` | 點擊「前往影片剪輯使用」或從首頁進入影片剪輯開啟配樂選單 | 影片剪輯配樂選單即時顯示剛存檔的「來自音樂剪輯」音檔，點擊即可加入影片 BGM 軌 | `ui-07-cross-workspace-bgm.png` |
| `UI-08` | 返回 Studio Hub 確認音訊專案出現於近期專案，重整瀏覽器重新點開續編，最後測試刪除該專案 | 重整後所有音軌、波形與 EQ 設定完整還原；刪除專案後卡片移除且無孤兒資料 | `ui-08-hub-audio-persistence.png` |

## 5. Edge-Case & Error-Handling Test Matrix

| Case ID | Category | Input / Trigger | Expected System Behavior | Verification Method |
| --- | --- | --- | --- | --- |
| `EC-01` | File Size Limit | 匯入超過 `200 MB` 的模擬大檔 | 阻擋匯入並回傳 `FILE_TOO_LARGE`，顯示中文提示 | Unit + Browser |
| `EC-02` | Track Limit | 已存在 12 條音軌時點擊「新增音軌」 | 按鈕 disabled 且 store 拒收，回傳 `TRACK_LIMIT_EXCEEDED` | Unit (`useAudioStore.test.ts`) |
| `EC-03` | Duration Limit | 拖曳或調慢片段使專案總長超過 `30 分鐘（1,800,000 ms）` | 阻擋操作並回傳 `DURATION_EXCEEDED` | Unit (`audioTimelineMath.test.ts`) |
| `EC-04` | Mobile 10m Warning | 於 `390x844` 行動端視口載入總長超過 `10 分鐘` 之專案 | 自動顯示可收合效能警訊條並降採樣波形至 `50 peaks/sec` | Unit + Browser |
| `EC-05` | Silent Video Extract | 匯入不含音軌的純靜音 MP4 檔 | 捕捉解碼錯誤回傳 `AUDIO_DECODE_FAILED` 並顯示清楚提示 | Browser / Mock |
| `EC-06` | Overlap Protection | 同軌將片段 B 拖曳覆蓋至片段 A 區間 | 自動磁吸貼齊邊界不重疊，或維持原位不破壞資料 | Unit (`audioTimelineMath.test.ts`) |
| `EC-07` | Normalize Silence | 對全靜音片段開啟 Peak Normalize | `computeNormalizeGain` 安全回傳 `1.0`（不產生 Infinity / NaN） | Unit (`peaksCalculator.test.ts`) |
| `EC-08` | Worker Abort | MP3 編碼進行至 50% 時點擊取消 | 立即呼叫 `worker.terminate()`，UI 恢復且無背景殘留運算 | Browser (`UI-06`) |
| `EC-09` | IndexedDB v1->v2 | 已有照片／影片草稿的瀏覽器升級開啟新版 | 既有照片與影片近期專案完整保留，無遷移錯誤 | Unit / Browser |
| `EC-10` | AudioContext Cleanup | 播放音樂時直接點擊返回 Studio Hub | 立即停止所有音訊輸出並關閉 `AudioContext`，背景無殘留聲音 | Browser (`UI-08`) |

## 6. Pre-Release Sign-Off & Rollback Criteria

- **Pre-Release Sign-Off**：
  - `docs/dev-plan/TASKS.md` 所有任務皆已標記 `- [x]`。
  - Section 2 四層 Terminal 指令全數退出碼為 `0`。
  - Section 4 八條 Browser Journey 皆於 Desktop 與 Mobile 通過且跨工作區配樂直通車運作無礙。
- **Rollback Criteria**：
  - 音樂剪輯實作完全隔離於 `src/features/audio/`；若整合階段發生異常，只需還原 `T3.2` 與 `T4.5` 對 Studio Hub 的三卡片改動即可無痛退回雙模式（修圖＋剪片），不影響任何既有照片與影片專案資料。
