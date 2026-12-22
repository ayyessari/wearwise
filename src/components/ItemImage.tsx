import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db } from '../db';

export function useBlobUrl(blob: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return setUrl(undefined);
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

export function ItemImage({ imageId, className = '', alt = '' }: { imageId: string; className?: string; alt?: string }) {
  const row = useLiveQuery(() => db.images.get(imageId), [imageId]);
  const url = useBlobUrl(row?.blob);
  if (!url) return <div className={`animate-pulse bg-gray-200 ${className}`} />;
  return <img src={url} alt={alt} className={`object-cover ${className}`} draggable={false} />;
}
