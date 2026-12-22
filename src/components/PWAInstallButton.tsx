import React from 'react';
import { Download } from 'lucide-react';

const APP_DOWNLOAD_URL = 'https://median.co/share/mbnrdjz#apk';

export const PWAInstallButton: React.FC = () => {
  return (
    <a
      href={APP_DOWNLOAD_URL}
      target="_blank"
      rel="noopener noreferrer"
      download
      aria-label="Download Ringtone Studio app APK"
      title="Download Ringtone Studio App"
      className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full border border-[var(--st-border-strong)] bg-[var(--st-card)] text-xs font-semibold text-[var(--st-ink)] hover:border-[#08CB00] transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
    >
      <Download className="w-3.5 h-3.5 text-[var(--st-green-ink)] shrink-0" />
      <span className="hidden sm:inline">Install</span>
    </a>
  );
};
