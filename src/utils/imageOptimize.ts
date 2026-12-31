export type ProfileMediaField = 'logoData' | 'buildingImageData' | 'principalPhotoData';

const PROFILE_MEDIA_SPECS: Record<
  ProfileMediaField,
  { maxWidth: number; maxHeight: number; targetMaxChars: number; preferAlpha: boolean }
> = {
  logoData: {
    maxWidth: 512,
    maxHeight: 512,
    targetMaxChars: 140_000,
    preferAlpha: true,
  },
  buildingImageData: {
    maxWidth: 1080,
    maxHeight: 540,
    targetMaxChars: 180_000,
    preferAlpha: false,
  },
  principalPhotoData: {
    maxWidth: 512,
    maxHeight: 512,
    targetMaxChars: 140_000,
    preferAlpha: false,
  },
};

export function optimizeImageDataUrl(
  dataUrl: string,
  field: ProfileMediaField
): Promise<string> {
  const spec = PROFILE_MEDIA_SPECS[field];
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return Promise.resolve(dataUrl || '');
  }
  if (dataUrl.length <= spec.targetMaxChars) {
    return Promise.resolve(dataUrl);
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(dataUrl);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width || spec.maxWidth;
        const srcH = img.naturalHeight || img.height || spec.maxHeight;
        let scale = Math.min(1, spec.maxWidth / srcW, spec.maxHeight / srcH);
        let best = '';

        const formats = spec.preferAlpha ? ['image/webp', 'image/png'] : ['image/jpeg', 'image/webp'];
        const qualities = [0.86, 0.76, 0.64, 0.5];

        for (let pass = 0; pass < 3; pass++) {
          const w = Math.max(32, Math.round(srcW * scale));
          const h = Math.max(32, Math.round(srcH * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) break;

          if (!spec.preferAlpha) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, w, h);
          } else {
            ctx.clearRect(0, 0, w, h);
          }
          ctx.drawImage(img, 0, 0, w, h);

          for (const fmt of formats) {
            for (const q of qualities) {
              const out = canvas.toDataURL(fmt, q);
              if (!out || out === 'data:,') continue;
              if (!best || out.length < best.length) {
                best = out;
              }
              if (out.length <= spec.targetMaxChars) {
                resolve(out);
                return;
              }
            }
          }
          scale *= 0.72;
        }

        resolve(best && best.length < dataUrl.length ? best : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
