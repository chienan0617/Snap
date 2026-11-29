/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CAS_API_BASE_URL?: string;
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_SAM_MODEL_BASE_URL?: string;
  readonly VITE_SAM_HF_MODEL_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
