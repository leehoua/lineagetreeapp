import { apiUpload } from '../api.js';
import { resizeImage } from './image.js';

/**
 * Shrink a portrait in the browser (square, max 480px JPEG) and upload it to the server,
 * which saves it in server/data/photos/. Resolves to the photo's URL.
 */
export async function uploadPersonPhoto(file) {
  let blob;
  try {
    blob = await resizeImage(file, { maxSize: 480, quality: 0.85, square: true, as: 'blob' });
  } catch (err) {
    if (err.message === 'That image could not be read') {
      throw new Error('Your browser cannot open this image type (for example HEIC). Please choose a JPEG or PNG.');
    }
    throw err;
  }
  const { url } = await apiUpload('/photos', blob);
  return url;
}
