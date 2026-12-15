(() => {
  'use strict';

  const bucketName = 'member-profile-photos';
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const signedSeconds = 300;
  const maxBatch = 30;
  const inputLimit = 15 * 1024 * 1024;
  const imageSize = 640;

  function read(result) {
    if (result.error) throw result.error;
    return result.data;
  }

  function imagePath(value, expectedUser) {
    if (typeof value !== 'string') return false;
    const [userId, fileName, extra] = value.split('/');
    return extra === undefined && typeof fileName === 'string' && fileName.endsWith('.jpg') &&
      uuidPattern.test(userId) && uuidPattern.test(fileName.slice(0, -4)) &&
      (!expectedUser || userId.toLowerCase() === expectedUser.toLowerCase());
  }

  function validatedSignedUrl(client, path, value) {
    try {
      const url = new URL(value);
      const host = new URL(client.supabaseUrl || window.RVA_ENV?.supabaseUrl);
      if (url.protocol === 'https:' && url.origin === host.origin && !url.username && !url.password &&
          decodeURIComponent(url.pathname) === '/storage/v1/object/sign/' + bucketName + '/' + path &&
          url.searchParams.has('token') && !url.hash) return url.href;
    } catch {
      // Unsigned or unrelated links must never be used as profile photos.
    }
    return null;
  }

  function storage(client) {
    return client.storage.from(bucketName);
  }

  async function sign(client, path) {
    if (!imagePath(path)) throw new Error('The saved profile photo is unavailable.');
    const data = read(await storage(client).createSignedUrl(path, signedSeconds));
    const url = validatedSignedUrl(client, path, data?.signedUrl);
    if (!url) throw new Error('The saved profile photo could not be opened.');
    return url;
  }

  async function getOwn(client) {
    const path = read(await client.rpc('get_my_member_profile_photo'));
    return path ? sign(client, path) : null;
  }

  async function getVisible(client, userIds) {
    const ids = [...new Set(userIds.filter(id => typeof id === 'string' && uuidPattern.test(id)).map(id => id.toLowerCase()))];
    const output = new Map();
    for (let start = 0; start < ids.length; start += maxBatch) {
      const batch = ids.slice(start, start + maxBatch);
      const rows = read(await client.rpc('get_visible_member_profile_photos', { p_user_ids: batch })) || [];
      const paths = new Map();
      for (const row of rows) {
        if (batch.includes(row.user_id) && imagePath(row.object_path, row.user_id)) {
          paths.set(row.object_path, row.user_id);
        }
      }
      if (!paths.size) continue;
      const photos = read(await storage(client).createSignedUrls([...paths.keys()], signedSeconds)) || [];
      for (const photo of photos) {
        if (!paths.has(photo.path) || photo.error) continue;
        const url = validatedSignedUrl(client, photo.path, photo.signedUrl);
        if (url) output.set(paths.get(photo.path), url);
      }
    }
    return output;
  }

  async function normalize(file) {
    if (!(file instanceof Blob) || !imageTypes.has(file.type) || !file.size || file.size > inputLimit) {
      throw new Error('Choose a JPG, PNG, or WebP photo up to 15 MB.');
    }
    let image;
    try {
      image = await createImageBitmap(file);
    } catch {
      throw new Error('That photo could not be opened. Choose another photo.');
    }
    try {
      if (image.width * image.height > 40_000_000) throw new Error('Choose a smaller photo under 40 megapixels.');
      const canvas = document.createElement('canvas');
      const side = Math.min(image.width, image.height);
      canvas.width = canvas.height = Math.min(side, imageSize);
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('This device could not prepare the photo.');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
      return await new Promise((resolve, reject) => canvas.toBlob(
        blob => blob?.type === 'image/jpeg' ? resolve(blob) : reject(new Error('The photo could not be prepared.')),
        'image/jpeg', 0.9,
      ));
    } finally {
      image.close();
    }
  }

  async function save(client, userId, file) {
    if (typeof userId !== 'string' || !uuidPattern.test(userId)) throw new Error('Sign in before adding a profile photo.');
    const upload = await normalize(file);
    const path = userId.toLowerCase() + '/' + window.crypto.randomUUID() + '.jpg';
    const photos = storage(client);
    read(await photos.upload(path, upload, { contentType: 'image/jpeg', cacheControl: '0', upsert: false }));
    try {
      const saved = read(await client.rpc('set_my_member_profile_photo', { p_object_path: path }));
      if (saved !== path) throw new Error('Your profile photo was not linked.');
    } catch (error) {
      // A lost response may follow a successful commit. Confirm the pointer before reporting the save as failed.
      const current = await Promise.resolve(client.rpc('get_my_member_profile_photo')).catch(() => null);
      if (current?.error || current?.data !== path) throw error;
    }
    return sign(client, path);
  }

  window.RVAProfilePhoto = Object.freeze({ getOwn, getVisible, save });
})();
