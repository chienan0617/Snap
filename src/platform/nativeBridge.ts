import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  getCurrentStudioHash,
  navigateToStudioRoute,
  parseStudioHash,
} from '../features/hub/routing/hashRouter';
import { formatExportFileNameWithHex } from './exportFileName';

let bridgeInitialized = false;

export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

function sanitizeExportFileName(fileName: string): string {
  const trimmed = fileName.trim().replace(/[\\/:*?"<>|]+/g, '_');
  return trimmed.length > 0 ? trimmed : formatExportFileNameWithHex(`ca-studio-${Date.now()}`, '');
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx < 0) {
        reject(new Error('Invalid DataURL encoding for native export'));
        return;
      }
      resolve(dataUrl.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to encode blob to base64'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Shares a Blob (PNG photo, MP4 video, or MP3/WAV audio) through the native Android Share sheet.
 */
export async function shareBlobNatively(
  blob: Blob,
  fileName: string,
  title = 'CA Studio 作品',
): Promise<void> {
  const safeName = sanitizeExportFileName(fileName);
  const base64Data = await blobToBase64(blob);
  const cachePath = `ca-studio-share/${safeName}`;

  const written = await Filesystem.writeFile({
    path: cachePath,
    data: base64Data,
    directory: Directory.Cache,
    recursive: true,
  });

  await Share.share({
    title,
    dialogTitle: '分享或儲存 CA Studio 作品',
    files: [written.uri],
  });
}

/**
 * Saves an exported Blob natively on Android: writes to Documents/CA Studio/<fileName>
 * and opens the native Share/Save sheet if scoped storage blocks direct Documents write.
 */
export async function saveBlobNatively(blob: Blob, fileName: string): Promise<string | null> {
  const safeName = sanitizeExportFileName(fileName);
  const base64Data = await blobToBase64(blob);

  try {
    const saved = await Filesystem.writeFile({
      path: `CA Studio/${safeName}`,
      data: base64Data,
      directory: Directory.Documents,
      recursive: true,
    });
    return saved.uri;
  } catch {
    // Scoped storage fallback: write to Cache and open Android Share / Save sheet
    await shareBlobNatively(blob, safeName);
    return null;
  }
}

/**
 * Initializes native Android chrome (Obsidian #0B0C10 StatusBar, SplashScreen hide)
 * and binds Android hardware/gesture Back button to CA Studio's Hash Router & modals.
 */
export function initNativePlatformBridge(): void {
  if (bridgeInitialized || !isNativePlatform()) return;
  bridgeInitialized = true;

  // Configure dark obsidian system bars matching DESIGN.md (#0B0C10)
  void StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
  void StatusBar.setBackgroundColor({ color: '#0B0C10' }).catch(() => undefined);
  void StatusBar.setOverlaysWebView({ overlay: false }).catch(() => undefined);

  // Hide splash screen smoothly once initial React tree mounts
  if (typeof window !== 'undefined') {
    window.requestAnimationFrame(() => {
      void SplashScreen.hide({ fadeOutDuration: 220 }).catch(() => undefined);
    });
  }

  // Bind Android hardware/gesture Back button to dialogs & Hash Router
  void CapApp.addListener('backButton', ({ canGoBack }) => {
    if (typeof document !== 'undefined') {
      const openDialog = document.querySelector('[role="dialog"], [aria-modal="true"]');
      if (openDialog) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return;
      }
    }

    const currentRoute = parseStudioHash(getCurrentStudioHash());
    if (currentRoute.workspace !== 'hub') {
      if (canGoBack && window.history.length > 1) {
        window.history.back();
      } else {
        navigateToStudioRoute({ workspace: 'hub', projectId: null });
      }
      return;
    }

    void CapApp.exitApp();
  }).catch(() => undefined);
}
