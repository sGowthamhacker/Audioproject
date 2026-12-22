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
      className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-xl border border-[#FFA239]/55 bg-[var(--st-card)] px-3.5 py-2 text-xs font-semibold text-[var(--st-ink)] shadow-xl"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#FFA239] shrink-0" />
      <span>Offline — saved ringtones stay available</span>
    </div>
  );
};
