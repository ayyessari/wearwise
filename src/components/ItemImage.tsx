import { useEffect, useState } from 'react';
import { getImage } from '../data/imageCache';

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

/** Shows a photo from the user's private storage (cached locally after the first load). */
export function ItemImage({ imageId, className = '', alt = '' }: { imageId: string; className?: string; alt?: string }) {
  const [blob, setBlob] = useState<Blob>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    getImage(imageId).then(
      (b) => alive && setBlob(b),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [imageId]);
  const url = useBlobUrl(blob);
  if (!url) return <div className={`${failed ? 'bg-gray-100' : 'animate-pulse bg-gray-200'} ${className}`} />;
  return <img src={url} alt={alt} className={`object-cover ${className}`} draggable={false} />;
}
