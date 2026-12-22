import React from 'react';
import { Download } from 'lucide-react';

export const PWAInstallButton: React.FC = () => {
  return (
    <a
      href="/api/download-app"
      download="RingtoneStudio.apk"
      aria-label="Download Ringtone Studio Android APK"
      title="Download Ringtone Studio App (.apk)"
      className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full border border-[var(--st-border-strong)] bg-[var(--st-card)] text-xs font-semibold text-[var(--st-ink)] hover:border-[#08CB00] transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
    >
      <Download className="w-3.5 h-3.5 text-[var(--st-green-ink)] shrink-0" />
      <span className="hidden sm:inline">Install</span>
    </a>
  );
};
