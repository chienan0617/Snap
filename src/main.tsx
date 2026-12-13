import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { App } from './App';
import { initNativePlatformBridge } from './platform/nativeBridge';
import { debugLogger } from './services/debugLogger';

debugLogger.installGlobalErrorHandlers();
initNativePlatformBridge();
debugLogger.info('app', 'boot', 'CA Studio 啟動完成', debugLogger.getEnvironmentSnapshot());

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
