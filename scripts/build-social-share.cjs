const { copyFile, readFile, writeFile, mkdir } = require('node:fs/promises');
const { existsSync } = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const palette = { green: '#163b33', cream: '#f8f6ef', gold: '#bd9446' };
const logoFile = 'assets/images/revitalized-logo-dark-approved-v69.png';

async function renderShareCard(root, item, width, height, escapeHtml, logo) {
  const artworkPanel = item.artwork
    ? `<rect x="634" y="50" width="516" height="530" rx="14" fill="${palette.cream}"/>
       <rect x="650" y="66" width="484" height="498" rx="10" fill="none" stroke="${palette.gold}" opacity=".65"/>`
    : `<path d="M1040 42v546m36-493v440" stroke="${palette.gold}" fill="none" opacity=".55"/>`;
  const titleSize = item.artwork ? 63 : 84;
  const lineHeight = item.artwork ? 75 : 91;
  const title = item.headline.map((line, index) =>
    `<text x="75" y="${273 + index * lineHeight}" font-family="Georgia, serif" font-size="${titleSize}"
      font-weight="700" fill="${palette.cream}">${escapeHtml(line)}</text>`).join('');
  const captionY = 299 + item.headline.length * lineHeight;
  const frame = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="${palette.green}"/>
    <path d="M75 176h84" stroke="${palette.gold}" stroke-width="4"/>
    <rect x="69" y="53" width="242" height="85" rx="6" fill="${palette.cream}"/>
    ${artworkPanel}
    ${title}
    <text x="75" y="${captionY}" font-family="Arial, sans-serif" font-size="23"
      fill="${palette.cream}">${escapeHtml(item.caption)}</text>
    <text x="75" y="552" font-family="Arial, sans-serif" font-size="21"
      fill="${palette.gold}">Live Longer. Live Better.</text>
  </svg>`);

  const layers = [{ input: logo, left: 85, top: 65 }];
  if (item.artwork) {
    const assetPath = path.join(root, item.artwork);
    let source = assetPath;
    if (item.artworkFormat === 'embedded-webp') {
      const embedded = (await readFile(assetPath, 'utf8')).match(/data:image\/webp;base64,([A-Za-z0-9+/=]+)["']/);
      if (!embedded) throw new Error(`Missing embedded WebP artwork for ${item.id}`);
      source = Buffer.from(embedded[1], 'base64');
    }
    const artwork = await sharp(source)
      .resize(456, 470, { fit: 'contain', background: palette.cream }).png().toBuffer();
    layers.push({ input: artwork, left: 664, top: 80 });
  }
  return sharp(frame).composite(layers).png({ compressionLevel: 9 }).toBuffer();
}

module.exports = async function buildSocialSharing(root, output, environment = process.env) {
  const { applySocialMeta, cardSize, escapeHtml, socialImagePath, socialOrigin, socialShareItems } =
    await import('../lib/social-share.mjs');
  const { CONTEXT, DEPLOY_URL, DEPLOY_PRIME_URL, SITE_NAME } = environment;
  const isPreview = (CONTEXT && CONTEXT !== 'production') || SITE_NAME === 'rva-affiliate-friday-20261124';
  const buildOrigin = isPreview
    ? (DEPLOY_URL || DEPLOY_PRIME_URL)
    : DEPLOY_PRIME_URL;
  const origin = socialOrigin(buildOrigin);
  const logo = await sharp(path.join(root, logoFile)).resize(210, 61, {
    fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 },
  }).png().toBuffer();
  await mkdir(path.join(output, 'assets/social-share'), { recursive: true });
  await mkdir(path.join(output, 'js'), { recursive: true });
  await mkdir(path.join(output, 'css'), { recursive: true });
  for (const asset of ['js/social-share-redirect.js', 'css/social-share.css']) {
    await copyFile(path.join(root, asset), path.join(output, asset));
  }

  await Promise.all(socialShareItems.map(async item => {
    const image = await renderShareCard(root, item, cardSize.width, cardSize.height, escapeHtml, logo);
    await writeFile(path.join(output, socialImagePath(item).slice(1)), image);
    if (!item.file) return;
    const file = path.join(output, item.file);
    // The isolated Health & Hope API deploy supplies this page at runtime.
    if (item.id === 'health-hope-live' && !existsSync(file)) return;
    await writeFile(file, applySocialMeta(await readFile(file, 'utf8'), item, origin), 'utf8');
  }));
  return socialShareItems.length;
};
