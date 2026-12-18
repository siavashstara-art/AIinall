import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import type { CopyDictionary } from '../../i18n/translations';

export const OfflineBanner: React.FC<{ t: CopyDictionary }> = ({ t }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 inset-x-4 z-50 mx-auto flex max-w-md items-start gap-3 rounded-xl border border-[#F59E0B]/35 bg-[#1A160B]/95 px-4 py-3 text-xs text-[#FDE68A] shadow-xl backdrop-blur-md lg:bottom-5"
    >
      <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
      <div className="space-y-0.5">
        <p className="font-semibold">{t.offline.title}</p>
        <p className="text-[#E5C97B]">{t.offline.detail}</p>
      </div>
    </div>
  );
};
