import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';

const IN_APP_SESSION_KEY = 'ringtone_studio_in_app_v1';

interface AppWindow extends Window {
  median?: unknown;
  gonative?: unknown;
  Capacitor?: { isNativePlatform?: () => boolean };
  cordova?: unknown;
  ReactNativeWebView?: unknown;
  AndroidInterface?: unknown;
}

function detectInstalledApp(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }

  try {
    if (sessionStorage.getItem(IN_APP_SESSION_KEY) === '1') {
      return true;
    }
  } catch {
    // ignore storage errors
  }

  const nav = navigator as Navigator & { standalone?: boolean };
  const win = window as AppWindow;
  const ua = nav.userAgent || '';

  const isStandaloneDisplay =
    nav.standalone === true ||
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches) ||
    Boolean(window.matchMedia?.('(display-mode: fullscreen)').matches) ||
    Boolean(window.matchMedia?.('(display-mode: minimal-ui)').matches);

  const isAndroidApkReferrer =
    typeof document !== 'undefined' && document.referrer.startsWith('android-app://');

  const isNativeBridge =
    Boolean(
      win.median ||
        win.gonative ||
        win.cordova ||
        win.ReactNativeWebView ||
        win.AndroidInterface
    ) || Boolean(win.Capacitor?.isNativePlatform?.());

  // Android WebView includes "; wv)" in UA; Median/GoNative apps include median/gonative or WebView UA
  const isAppWebViewUa = /;\s*wv\)/i.test(ua) || /\b(median|gonative)\b/i.test(ua);

  const detected =
    isStandaloneDisplay || isAndroidApkReferrer || isNativeBridge || isAppWebViewUa;

  if (detected) {
    try {
      sessionStorage.setItem(IN_APP_SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }

  return detected;
}

export function useIsInsideInstalledApp(): boolean {
  const [isInsideApp, setIsInsideApp] = useState<boolean>(() => detectInstalledApp());

  useEffect(() => {
    const refreshDetection = () => {
      if (detectInstalledApp()) {
        setIsInsideApp(true);
      }
    };

    refreshDetection();

    // Catch delayed WebView/Median bridge injection shortly after load
    const timerId = window.setTimeout(refreshDetection, 450);

    const standaloneQuery = window.matchMedia?.('(display-mode: standalone)');
    const onDisplayChange = () => {
      setIsInsideApp(detectInstalledApp());
    };
    standaloneQuery?.addEventListener?.('change', onDisplayChange);

    return () => {
      window.clearTimeout(timerId);
      standaloneQuery?.removeEventListener?.('change', onDisplayChange);
    };
  }, []);

  return isInsideApp;
}

export const PWAInstallButton: React.FC = () => {
  const isInsideApp = useIsInsideInstalledApp();

  if (isInsideApp) {
    return null;
  }

  return (
    <a
      href="/api/download-app"
      download="RingtoneStudio.apk"
      aria-label="Download Ringtone Studio Android APK"
      title="Download Ringtone Studio App (.apk)"
      className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full studio-btn-secondary text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
    >
      <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[var(--st-accent-ink)] shrink-0" />
      <span className="hidden sm:inline">Install</span>
    </a>
  );
};
