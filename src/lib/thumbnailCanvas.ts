function renderScaledThumbnail(
  source: HTMLVideoElement | HTMLImageElement,
  srcWidth: number,
  srcHeight: number,
  fallbackWidth: number,
  fallbackHeight: number
): Promise<Blob | null> {
  const maxDim = 640;
  let width = srcWidth || fallbackWidth;
  let height = srcHeight || fallbackHeight;

  if (width > maxDim || height > maxDim) {
    if (width > height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.9);
  });
}

export async function generateVideoThumbnail(file: File | Blob): Promise<Blob | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    video.src = url;
    video.muted = true;
    video.playsInline = true;

    const finish = (blob: Blob | null) => {
      clearTimeout(timeout);
      URL.revokeObjectURL(url);
      resolve(blob);
    };
    const timeout = setTimeout(() => finish(null), 5000);

    video.onloadeddata = () => {
      video.currentTime = Math.min(1.0, video.duration / 2 || 0);
    };
    video.onseeked = () => {
      void renderScaledThumbnail(video, video.videoWidth, video.videoHeight, 640, 360).then(finish);
    };
    video.onerror = () => finish(null);
  });
}

export async function generateImageThumbnail(file: File | Blob): Promise<Blob | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.src = url;

    const finish = (blob: Blob | null) => {
      clearTimeout(timeout);
      URL.revokeObjectURL(url);
      resolve(blob);
    };
    const timeout = setTimeout(() => finish(null), 5000);

    img.onload = () => {
      void renderScaledThumbnail(img, img.width, img.height, 640, 640).then(finish);
    };
    img.onerror = () => finish(null);
  });
}
