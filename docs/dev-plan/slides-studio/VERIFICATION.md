# CA Studio — Slides Studio Verification Gates (`VERIFICATION.md`)

## 1. Verification Philosophy & Hard Stop Rules

- 所有自動化指令必須退出碼為 `0`，且 Antigravity Browser 雙端驗收全數通過，方可標記任務或 Phase 完成。
- 驗證失敗時必須修復根因並重跑該 Phase 完整 Gate；嚴禁以 `any`、`@ts-ignore`、`eslint-disable` 或跳過測試規避。

## 2. Executable Terminal Verification Suite

| Tier | Command | Expected Output / Exit Criteria | When to Run |
| --- | --- | --- | --- |
| Typecheck | `npx tsc --noEmit` | 零型別錯誤，Exit Code `0` | 每個 Task / Phase 結束後 |
| Lint | `npm run lint` | 零 ESLint Error，Exit Code `0` | Phase 2、3、4、5、6 結束後 |
| Unit Tests | `npx vitest run src/features/slides src/features/hub` | 所有測試檔 100% 通過，0 failed，Exit Code `0` | Phase 1、2、3、6 結束後 |
| Production Build | `npm run build` | Vite 打包成功且簡報與匯出庫獨立拆 chunk，Exit Code `0` | Phase 0、5、6 結束後 |

## 3. Phase-by-Phase Gate Matrix

| Phase | Required Commands | Required Artifacts / Observable Checks | Sign-Off Criteria |
| --- | --- | --- | --- |
| Phase 0 | `npx tsc --noEmit && npm run build` | 4 個匯出套件安裝無衝突、8 類元素與比例常數就緒 | Exit Code `0` |
| Phase 1 | `npx vitest run src/features/slides` | `slideGeometry`、`chartSvgBuilder` 測試通過，6 套範本型別無誤 | Exit Code `0` |
| Phase 2 | `npx tsc --noEmit && npm run lint && npx vitest run src/features/slides` | `studioAssetVault` 與 `useSlidesStore`（50 步 Undo/Redo）測試全綠 | Exit Code `0` |
| Phase 3 | `npx tsc --noEmit && npm run lint && npx vitest run src/features/slides/__tests__/pptxExporter.test.ts` | PPTX 原生映射、PDF 與 PNG-ZIP 匯出器編譯測試通過 | Exit Code `0` |
| Phase 4 | `npx tsc --noEmit && npm run lint` | Canva 風格縮放畫布、8 類元素、素材抽屜、屬性／圖層面板與縮圖列完成 | Exit Code `0` |
| Phase 5 | `npx tsc --noEmit && npm run lint && npm run build` | 全螢幕放映模式與四合一 Studio Hub 懶載入打包無誤 | Exit Code `0` |
| Phase 6 | 全套 Tier 指令 + Antigravity Browser 8 條 User Journeys | 雙端視口截圖、Console 零錯誤、三格式匯出成功 | 100% 通過 |

## 4. Antigravity Browser UI & Visual Verification Checklist

- **Target Viewports**：Desktop (`1440x900`)、Tablet (`768x1024`)、Mobile (`390x844`)。
- **Console & Network Invariants**：
  - 全程零未捕捉 `console.error`、零未處理 Promise Rejection。
  - 編輯、放映與三格式匯出期間零未預期外部網路請求（100% 純本地端運算）。

| Journey ID | User Flow Steps | Expected Visual & State Result | Screenshot Artifact |
| --- | --- | --- | --- |
| `UI-01` | 開啟 CA Studio 首頁，分別於 Desktop (`1440x900`) 與 Mobile (`390x844`) 檢視四合一 Studio Hub | 整齊呈現「修圖工作室」、「影片剪輯」、「音樂剪輯」、「簡報設計」四張毛玻璃主卡片與近期專案篩選列，無水平溢位 | `ui-01-quad-mode-hub.png` |
| `UI-02` | 進入「簡報設計」，從左側範本抽屜套用「封面」與「數據圖表」範本，新增第三頁並於縮圖列拖曳調換順序 | 多頁等比縮圖即時同步，比例切換（`16:9` -> `9:16` -> `16:9`）畫布自適應縮放不裁切 | `ui-02-templates-and-filmstrip.png` |
| `UI-03` | 開啟「Studio 素材庫」抽屜插入一張去背貼圖，再新增毛玻璃卡片、富文字盒、可編輯表格與柱狀圖並修改圖表數值 | 8 類元素清晰渲染；拖曳元素經過畫布中心自動顯示磁吸參考線；修改圖表數值 SVG 即時重繪 | `ui-03-elements-and-snapping.png` |
| `UI-04` | 多選兩個元素執行「群組（Group）」並同步移動，於右側圖層面板調整 Z-Index 與鎖定元素，測試 Undo / Redo | 群組後同步拖曳無錯位，鎖定後無法被誤拖或刪除，Undo/Redo 精準還原每一步 | `ui-04-group-layers-undo.png` |
| `UI-05` | 設定投影片切換轉場（淡入）與元素入場動畫（上浮），填入講者備忘稿並點擊頂部「放映」 | 進入全螢幕放映模式隱藏編輯控制框，方向鍵翻頁觸發轉場與入場動畫，雷射指示點順暢跟隨滑鼠，ESC 乾淨退出 | `ui-05-present-mode.png` |
| `UI-06` | 開啟匯出彈窗執行「可編輯 PPTX」匯出 | 進度條到達 100% 並成功下載 `.pptx` 檔案，Console 零錯誤 | `ui-06-export-pptx.png` |
| `UI-07` | 於匯出彈窗依序執行「高清 PDF」與「逐頁 PNG (ZIP)」匯出（含一次中途取消測試） | 取消立即中止不卡死；完整執行分別下載合法 `.pdf` 與 `.zip` 壓縮檔 | `ui-07-export-pdf-pngzip.png` |
| `UI-08` | 返回 Studio Hub 確認簡報出現在近期專案，重整瀏覽器重新點開續編，最後測試刪除該簡報 | 重整後所有投影片、文字、表格、圖表與備忘稿完整還原；刪除後卡片移除且無殘留 | `ui-08-hub-slides-persistence.png` |

## 5. Edge-Case & Error-Handling Test Matrix

| Case ID | Category | Input / Trigger | Expected System Behavior | Verification Method |
| --- | --- | --- | --- | --- |
| `EC-01` | Slide Limit | 已達 `60` 頁時嘗試新增第 61 頁 | 按鈕停用並回傳 `SLIDE_LIMIT_EXCEEDED` 提示 | Unit (`useSlidesStore.test.ts`) |
| `EC-02` | Last Slide Guard | 僅剩 1 頁投影片時點擊刪除 | 阻擋刪除或重置為 1 張空白頁，維持 `slides.length >= 1` | Unit (`useSlidesStore.test.ts`) |
| `EC-03` | IME Composition | 在文字盒以中文注音組字（`isComposing: true`）時按 `Backspace` | 僅刪除注音字元，絕不觸發畫布刪除整個文字盒 | Browser (`UI-03`) |
| `EC-04` | Locked Element | 選取已鎖定元素並拖曳或按 `Delete` | 位置不變且不會被刪除 | Browser (`UI-04`) |
| `EC-05` | Zero Chart Data | 圖表所有數值輸入 `0` 並切換至圓餅圖 | `buildPieChartSlices` 安全回傳空切片，無 `NaN` SVG 錯誤 | Unit (`chartSvgBuilder.test.ts`) |
| `EC-06` | Missing Media | 簡報內嵌之影片／配樂已於其他工作區刪除 | 畫布顯示友善佔位卡，不拋出未捕捉例外 | Browser / Mock |
| `EC-07` | Present Media Stop | 放映模式播放內嵌影片途中直接按 `ESC` 離開 | 立即暫停並歸零所有內嵌 `<video>` 與 `<audio>`，背景無殘留聲音 | Browser (`UI-05`) |
| `EC-08` | Export Abort | PDF 逐頁光柵化進行至 50% 時點擊「取消」 | 立即中止迴圈、清除離屏 DOM，按鈕恢復可點 | Browser (`UI-07`) |
| `EC-09` | Viewport Resize | 視窗由 `1440x900` 縮放至 `390x844` 後拖曳元素 | 邏輯座標不漂移，僅 `stageScale` 動態重算 | Unit (`slideGeometry.test.ts`) + Browser |
| `EC-10` | Empty Asset Vault | 尚未建立任何貼圖或配樂時開啟「Studio 素材庫」 | 顯示清爽空狀態與引導說明，不報錯 | Browser (`UI-03`) |

## 6. Pre-Release Sign-Off & Rollback Criteria

- **Pre-Release Sign-Off**：
  - `docs/dev-plan/TASKS.md` 全部任務標記 `- [x]`。
  - Section 2 四層 Terminal 指令全數退出碼為 `0`。
  - Section 4 八條 Browser Journey 全數通過且三格式匯出成功。
- **Rollback Criteria**：
  - 所有簡報實作隔離於 `src/features/slides/`；若整合階段發生回歸，僅需還原 `T5.2` 對 `StudioHubPage` 與 `WorkspaceShell` 的改動即可無痛退回三模式，不影響任何既有照片、影片與音訊專案。
