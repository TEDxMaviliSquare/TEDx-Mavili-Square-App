import React, { useState } from 'react';
import { Film } from 'lucide-react';

interface ResilientImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  fallbackLabel?: string;
}

export const ResilientImage: React.FC<ResilientImageProps> = ({
  src,
  alt,
  className = '',
  fallbackLabel,
  loading = 'lazy',
  decoding = 'async',
  ...rest
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#0C0C10] text-zinc-500 ${className}`}
        role="img"
        aria-label={alt || fallbackLabel || 'Media thumbnail'}
      >
        <Film className="w-7 h-7 text-zinc-600 mb-1.5" />
        {fallbackLabel && (
          <span className="text-[11px] font-medium text-zinc-500 px-3 text-center line-clamp-1">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding={decoding}
      onError={() => setFailed(true)}
      className={className}
      {...rest}
    />
  );
};
