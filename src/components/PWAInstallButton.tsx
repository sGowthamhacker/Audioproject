import React from 'react';
import { Download } from 'lucide-react';

export const PWAInstallButton: React.FC = () => {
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
