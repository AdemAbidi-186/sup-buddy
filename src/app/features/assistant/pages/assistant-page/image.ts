/* Taille maximale du plus grand côté : assez pour lire un énoncé, sans alourdir la requête */
const MAX_SIDE = 1600;

/** Image réduite et convertie en JPEG (data:image/jpeg;base64,…), le seul format accepté par l'API. */
export async function toJpeg(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d')!;
  /* Fond blanc : une image transparente (capture, PNG) resterait lisible */
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}
