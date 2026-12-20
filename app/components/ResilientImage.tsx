'use client';

import React, { useState } from 'react';
import { ImageOff, Lock } from 'lucide-react';
import { isLegacyQuotaLockedImageUrl } from '@/app/lib/uploadImage';

export interface ResilientImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src: string;
  fallbackClassName?: string;
  iconClassName?: string;
}

/**
 * Drop-in image renderer that uses native browser image loading (avoiding CORS-cache mismatches)
 * and shows a clean placeholder card instead of broken-image icons (e.g. HTTP 402/404).
 */
export const ResilientImage = React.memo(function ResilientImage({
  src,
  alt = '',
  className = '',
  fallbackClassName = '',
  iconClassName = 'w-4 h-4',
  onClick,
  title,
  crossOrigin,
  onError,
  ...rest
}: ResilientImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanSrc = typeof src === 'string' ? src.trim() : '';
  const hasError = !cleanSrc || failedSrc === cleanSrc;
  const isQuotaLocked = isLegacyQuotaLockedImageUrl(cleanSrc);

  if (hasError) {
    const fallbackTitle = isQuotaLocked
      ? 'ຮູບເກົ່າຈາກ Supabase ຖືກລັອກໂຄຕ້າຊົ່ວຄາວ (HTTP 402) — ຮູບໃໝ່ຢູ່ R2 ເບິ່ງໄດ້ປົກກະຕິ'
      : title || 'ບໍ່ສາມາດໂຫຼດຮູບພາບໄດ້';

    return (
      <div
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        onClick={onClick}
        onKeyDown={
          onClick
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onClick(e as unknown as React.MouseEvent<HTMLImageElement>);
                }
              }
            : undefined
        }
        title={fallbackTitle}
        aria-label={alt || fallbackTitle}
        className={`${className} ${fallbackClassName} flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-800/90 text-slate-400 dark:text-slate-500 select-none overflow-hidden`}
      >
        {isQuotaLocked ? (
          <Lock className={`${iconClassName} text-amber-500/80 dark:text-amber-400/80`} />
        ) : (
          <ImageOff className={iconClassName} />
        )}
      </div>
    );
  }

  return (
    <img
      {...rest}
      src={cleanSrc}
      alt={alt}
      title={title}
      crossOrigin={crossOrigin}
      className={className}
      onClick={onClick}
      onError={(e) => {
        setFailedSrc(cleanSrc);
        onError?.(e);
      }}
    />
  );
});
