import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../utils/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isElectron, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || isElectron) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] text-[#F4C44E] hover:bg-[#132D52] font-bold transition-colors ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'w-full py-2.5 px-4 text-xs'
        } ${className}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'Install App' : 'Install Android / Mobile App'}</span>
      </button>
    );
  }

  if (isIOS || isAndroid) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-[#0B1F3A] hover:bg-slate-50 font-semibold transition-colors ${
            compact ? 'px-2.5 py-1.5 text-[11px]' : 'w-full py-2 px-4 text-xs'
          } ${className}`}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0 text-[#A67C24]" />
          <span>{isIOS ? 'Install on iPhone' : 'Install on Android'}</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl border border-slate-200 text-left space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0B1F3A]">
                  {isIOS ? 'Install on iPhone / iPad' : 'Install on Android Phone'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="p-1 text-slate-500 hover:text-slate-800"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {isIOS ? (
                <ol className="text-xs text-slate-700 space-y-1.5 list-decimal list-inside">
                  <li>Safari toolbar mein <strong>Share</strong> button dabayein.</li>
                  <li>Neeche scroll karke <strong>Add to Home Screen</strong> choose karein.</li>
                  <li>Top-right <strong>Add</strong> dabate hi SGTB ERP icon aa jayega.</li>
                </ol>
              ) : (
                <ol className="text-xs text-slate-700 space-y-1.5 list-decimal list-inside">
                  <li>Chrome browser mein top-right <strong>⋮ (3 dots)</strong> menu kholein.</li>
                  <li><strong>Install app</strong> ya <strong>Add to Home screen</strong> dabayein.</li>
                  <li>Confirm karein — phone par full-screen app install ho jayegi.</li>
                </ol>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full rounded-lg bg-[#0B1F3A] text-white py-2 text-xs font-bold hover:bg-[#132D52]"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { isElectron } = usePWAInstall();

  if (isOnline || isElectron) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg no-print">
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
      <span>Offline Mode — Cached view active</span>
    </div>
  );
};
