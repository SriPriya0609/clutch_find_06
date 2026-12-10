import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, storage } from './firebase';

export interface UploadedImageResult {
  imageUrl: string;
  previewBase64: string;
  mimeType: string;
  provider: 'firebase-storage' | 'server-uploads';
}

async function compressImageToBase64(file: File): Promise<{ base64: string; mimeType: string; blob: Blob }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('The selected file is not a valid image.'));
      img.onload = () => {
        const maxDim = 1200;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas image processing failed.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        const mimeType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(mimeType, 0.85);
        const base64 = dataUrl.split(',')[1] || '';

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Failed to encode compressed image.'));
              return;
            }
            resolve({ base64, mimeType, blob });
          },
          mimeType,
          0.85
        );
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadItemImage(file: File): Promise<UploadedImageResult> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in before uploading item photos.');
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Only JPEG, PNG, or WEBP photos are supported.');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Please select an image smaller than 8 MB.');
  }

  const { base64, mimeType, blob } = await compressImageToBase64(file);
  const ext = mimeType === 'image/png' ? 'png' : 'jpg';
  const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  // Primary: Firebase Storage
  try {
    const storageRef = ref(storage, `items/${user.uid}/${safeName}`);
    const uploadTask = uploadBytes(storageRef, blob, { contentType: mimeType });
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('storage-timeout')), 8000)
    );
    await Promise.race([uploadTask, timeoutPromise]);
    const downloadUrl = await getDownloadURL(storageRef);
    return {
      imageUrl: downloadUrl,
      previewBase64: base64,
      mimeType,
      provider: 'firebase-storage',
    };
  } catch {
    // Graceful fallback to verified server upload endpoint if Firebase Storage bucket is not activated yet
    const token = await user.getIdToken();
    const response = await fetch('/api/uploads', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        imageBase64: base64,
        fileName: file.name.replace(/\.[^.]+$/, ''),
      }),
    });

    if (!response.ok) {
      const errData = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || 'Image upload failed. Please try again.');
    }

    const data = (await response.json()) as { url: string };
    return {
      imageUrl: data.url,
      previewBase64: base64,
      mimeType,
      provider: 'server-uploads',
    };
  }
}
