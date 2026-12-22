import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-5 left-3.5 sm:left-4 z-50 inline-flex items-center gap-2 rounded-2xl studio-glass-pane border-[#FFA239]/55 px-3.5 py-2.5 text-xs font-semibold text-[var(--st-ink)]"
    >
      <WifiOff className="w-3.5 h-3.5 text-[var(--st-amber-ink)] shrink-0" />
      <span>Offline · saved ringtones stay available</span>
    </div>
  );
};
