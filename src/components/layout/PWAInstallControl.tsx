import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import type { CopyDictionary } from '../../i18n/translations';
import { Button } from '../design-system/Button';

interface PWAInstallControlProps {
  t: CopyDictionary;
  compact?: boolean;
}

export const PWAInstallControl: React.FC<PWAInstallControlProps> = ({ t, compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled) {
    if (compact) return null;
    return <p className="text-xs text-[#2DD4BF]">{t.settings.installedLabel}</p>;
  }

  if (isInstallable) {
    return (
      <Button variant={compact ? 'turquoise' : 'secondary'} size="sm" onClick={() => void install()}>
        <Download className="h-4 w-4" aria-hidden="true" />
        <span>{t.settings.installApp}</span>
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button variant="secondary" size="sm" onClick={() => setShowIosGuide(true)}>
          <Smartphone className="h-4 w-4" aria-hidden="true" />
          <span>{t.settings.installApp}</span>
        </Button>
        {showIosGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <div className="tavana-glass w-full max-w-sm rounded-2xl p-6 space-y-4">
              <h3 className="text-base font-semibold text-[#F1F5FD]">{t.settings.installApp}</h3>
              <p className="text-sm leading-6 text-[#9BA9C6]">{t.settings.iosInstallHint}</p>
              <Button variant="primary" fullWidth onClick={() => setShowIosGuide(false)}>
                {t.close}
              </Button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
