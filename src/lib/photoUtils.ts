import type { ExperiencePhoto } from '@/types/analysis';

const MAX_EDGE = 900;
const JPEG_QUALITY = 0.78;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

/**
 * 写真をブラウザ内だけで縮小する。外部送信はしない。
 * localStorage の容量を圧迫しにくいよう、長辺900pxのJPEGへ変換する。
 */
export async function fileToExperiencePhoto(
  file: File,
): Promise<ExperiencePhoto> {
  if (!file.type.startsWith('image/')) {
    throw new Error('画像ファイルを選んでください。');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('写真が大きすぎます。25MB以下の画像を選んでください。');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl);
    const scale = Math.min(1, MAX_EDGE / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('写真を読み込めませんでした。');
    context.drawImage(image, 0, 0, width, height);
    return {
      dataUrl: canvas.toDataURL('image/jpeg', JPEG_QUALITY),
      name: file.name,
      description: '',
      aiDescription:
        'デモ写真分析：写真が記録されました。写っている物や場面を、あなたの言葉で下の説明欄へ補ってください。人物の性格・能力・感情は推測しません。',
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('写真を読み込めませんでした。'));
    image.src = src;
  });
}
