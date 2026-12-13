# CA Studio — Slides Studio Antigravity `/plan` Handoff (`HANDOFF_PROMPT.md`)

## 1. Open Assumptions Review

所有關鍵架構、四合一 Studio Hub 升級、Canva 等級 8 類元素（含富文字、毛玻璃卡、表格、SVG 圖表、內嵌影音與 Studio 去背貼圖）、統一 JSON AST ＋ DOM/SVG 邏輯座標舞台、全螢幕放映模式與 PPTX／PDF／PNG-ZIP 三格式純前端匯出決策皆已由使用者明確確認；本套件包含零項 `[ASSUMPTION]` 假設項目。

---

## 2. Quick Setup Instructions

1. 將壓縮檔 `ca-studio-slides-studio-dev-plan.zip` 解壓縮至 **CA Studio 專案根目錄**，確認以下 5 份檔案定位正確：
   - `AGENTS.md`（專案根目錄，已升級為圖／影／音／簡報四模式全局規則）
   - `docs/dev-plan/ARCHITECTURE.md`
   - `docs/dev-plan/TASKS.md`
   - `docs/dev-plan/VERIFICATION.md`
   - `docs/dev-plan/HANDOFF_PROMPT.md`
2. 確認 Google Antigravity 已於 Workspace Rules 載入更新後的 `AGENTS.md`。
3. 開啟 Antigravity Planning 模式（`/plan`），貼上下方啟動提示詞開始執行。

---

## 3. Primary Kickoff Prompt (Copy-Paste into Antigravity `/plan`)

```text
/plan 請完整閱讀 @AGENTS.md、@docs/dev-plan/ARCHITECTURE.md、@docs/dev-plan/TASKS.md 與 @docs/dev-plan/VERIFICATION.md，並先盤點目前 CA Studio 專案的既有 Studio Hub、去背貼圖庫、影音專案與 package.json（對應 T0.1）。

在撰寫或修改任何程式碼之前，請嚴格遵守以下規則：
1. 嚴格遵守 @AGENTS.md 的所有 Guardrails（元素座標一律存邏輯畫布像素、PPTX 匯出須維持原生可編輯文字／表格／圖表、中文輸入法 IME 組字時禁止誤觸刪除快捷鍵、僅核准新增 pptxgenjs / jspdf / html-to-image / jszip）。
2. 先產出 Phase 0 與 Phase 1 的 Implementation Plan Artifact（清楚列出盤點結果與預計建立／修改的檔案清單），完成後立即停止並等待使用者審核回覆 Proceed，切勿提前寫碼。
3. 若盤點既有程式碼後發現任何與 @docs/dev-plan/ARCHITECTURE.md 契約衝突處，請於 Artifact 頂部明確條列並詢問確認，禁止靜默偏離規格。
4. 後續執行時嚴格依照 @docs/dev-plan/TASKS.md 的 Phase 與依賴順序進行，僅對 [PARALLEL-SAFE] 群組派發平行 Subagent，並於實際通過 @docs/dev-plan/VERIFICATION.md 對應 Done Gate（Exit Code 0）後才勾選任務進度。
```

---

## 4. Phase-by-Phase Continuation Prompts

### Advancing to Next Phase

```text
目前 Phase <N-1> 已通過 @docs/dev-plan/VERIFICATION.md 對應驗證 Gate。請繼續依 @docs/dev-plan/TASKS.md 執行 Phase <N> 全部任務（嚴格遵守 [PARALLEL-SAFE] 檔案隔離與 @AGENTS.md 規範），完成後執行 Phase <N> 對應的 Terminal 驗證並回報結果。
```

### Browser UI Verification Pass

```text
請啟動開發伺服器並使用 Antigravity Browser 工具，依序於 Desktop (1440x900)、Tablet (768x1024) 與 Mobile (390x844) 視口執行 @docs/dev-plan/VERIFICATION.md Section 4 的全部 8 條 User Journeys（含 Studio 素材插入、磁吸對齊、全螢幕放映與 PPTX／PDF／PNG-ZIP 三格式匯出）與 Console 零錯誤檢查，並回報驗證結果與截圖摘要。
```

### Context Recovery / New Session Resume

```text
請讀取 @AGENTS.md 與 @docs/dev-plan/TASKS.md 的任務核取進度，盤點目前工作區已完成與待實作的檔案，從第一個仍為 `- [ ]` 或 `- [/]` 的任務無縫接續執行，並嚴格遵守 @docs/dev-plan/VERIFICATION.md 的所有驗證關卡。
```
