import React, { useState } from 'react';
import { PackageSearch } from 'lucide-react';

interface ItemImageProps {
  src?: string;
  alt: string;
  category?: string;
  className?: string;
}

export const ItemImage: React.FC<ItemImageProps> = ({
  src,
  alt,
  category,
  className = 'w-full h-48 object-cover',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} bg-gradient-to-br from-slate-100 via-slate-200/70 to-blue-50 flex flex-col items-center justify-center p-4 text-center border-b border-slate-200`}
      >
        <PackageSearch className="w-8 h-8 text-slate-400 mb-2" />
        <span className="text-xs font-medium text-slate-600 line-clamp-1">{alt}</span>
        {category && <span className="text-[11px] text-slate-400 mt-0.5">{category}</span>}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
