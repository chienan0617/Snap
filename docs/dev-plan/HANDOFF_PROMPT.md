# CA Studio — Antigravity `/plan` Handoff & Continuation Prompts (`HANDOFF_PROMPT.md`)

## 1. Open Assumptions Review

所有關鍵架構、主畫面改版、影片剪輯 MVP 範圍、WebCodecs 匯出路線、10 分鐘／500MB 素材護欄與共用功能決策皆已由使用者明確確認；本套件包含零項 `[ASSUMPTION]` 假設項目。

---

## 2. Quick Setup Instructions

1. 將壓縮檔 `ca-studio-video-hub-dev-plan.zip` 解壓縮至 **CA Studio 專案根目錄**，確認檔案位於：
   - `AGENTS.md`（專案根目錄）
   - `docs/dev-plan/ARCHITECTURE.md`
   - `docs/dev-plan/TASKS.md`
   - `docs/dev-plan/VERIFICATION.md`
   - `docs/dev-plan/HANDOFF_PROMPT.md`
2. 確認 Google Antigravity 已偵測到專案根目錄的 `AGENTS.md` 作為 Workspace Rules。
3. 於 Antigravity 開啟 Planning 模式（`/plan`），貼上下方啟動提示詞即可開始執行。

---

## 3. Primary Kickoff Prompt (Copy-Paste into Antigravity `/plan`)

```text
/plan 請完整閱讀 @AGENTS.md、@docs/dev-plan/ARCHITECTURE.md、@docs/dev-plan/TASKS.md 與 @docs/dev-plan/VERIFICATION.md，並先盤點目前 CA Studio 專案的實際檔案結構、package.json、主編輯器入口、CA_logo 路徑與既有濾鏡／調色／貼圖實作（對應 T0.1）。

在撰寫或修改任何程式碼之前，請嚴格遵守以下規則：
1. 嚴格遵守 @AGENTS.md 中的所有 Guardrails（禁止引入 FFmpeg.wasm 或要求 COOP/COEP、禁止破壞既有修圖與去背功能、禁止遺漏 VideoFrame.close()、僅核准新增 mp4-muxer 套件）。
2. 先產出 Phase 0 與 Phase 1 的 Implementation Plan Artifact（清楚列出盤點到的既有檔案對應策略與預計建立的檔案清單），完成後立即停止並等待使用者審核回覆 Proceed，切勿提前寫碼。
3. 若盤點既有程式碼後發現任何與 @docs/dev-plan/ARCHITECTURE.md 契約衝突之處，請於 Artifact 頂部明確條列並詢問確認，禁止靜默偏離規格。
4. 後續執行時嚴格依照 @docs/dev-plan/TASKS.md 的 Phase 與依賴順序進行，僅對標記 [PARALLEL-SAFE] 且檔案不重疊的群組派發平行 Subagent，並於實際通過 @docs/dev-plan/VERIFICATION.md 對應 Done Gate（Exit Code 0）後才勾選任務進度。
```

---

## 4. Phase-by-Phase Continuation Prompts

### Advancing to Next Phase

```text
目前 Phase <N-1> 已通過 @docs/dev-plan/VERIFICATION.md 對應驗證 Gate。請繼續依 @docs/dev-plan/TASKS.md 執行 Phase <N> 全部任務（嚴格遵守 [PARALLEL-SAFE] 檔案隔離與 @AGENTS.md 規範），完成後執行 Phase <N> 對應的 Terminal 驗證並回報結果。
```

### Browser UI Verification Pass

```text
請啟動開發伺服器並使用 Antigravity Browser 工具，依序於 Desktop (1440x900)、Tablet (768x1024) 與 Mobile (390x844) 視口執行 @docs/dev-plan/VERIFICATION.md Section 4 的全部 8 條 User Journeys 與 Console 零錯誤檢查，並回報每條 Journey 的驗證結果與截圖摘要。
```

### Context Recovery / New Session Resume

```text
請讀取 @AGENTS.md 與 @docs/dev-plan/TASKS.md 的任務核取進度，盤點目前工作區已完成與待實作的檔案，從第一個仍為 `- [ ]` 或 `- [/]` 的任務無縫接續執行，並嚴格遵守 @docs/dev-plan/VERIFICATION.md 的所有驗證關卡。
```
