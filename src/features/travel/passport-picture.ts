import spaceMono from '@fontsource/space-mono/files/space-mono-latin-700-normal.woff2?url';
import { PAGE } from './passport-model';

const SCALE = 3;

const asData = async (url: string): Promise<string> => {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('unreadable'));
    reader.readAsDataURL(blob);
  });
};

const loaded = async (src: string, crossOrigin?: 'anonymous'): Promise<HTMLImageElement> => {
  const image = new Image();
  if (crossOrigin) image.crossOrigin = crossOrigin;
  image.src = src;
  await image.decode();
  return image;
};

/** A flag's bytes by way of a canvas: the site's rules let pictures, and not requests, reach its host. */
async function flagData(url: string): Promise<string> {
  // A copy already kept without leave to read it would be refused, so this asks under another address.
  const flag = await loaded(`${url}?picture`, 'anonymous');
  const canvas = Object.assign(document.createElement('canvas'), { width: flag.naturalWidth, height: flag.naturalHeight });
  canvas.getContext('2d')!.drawImage(flag, 0, 0);
  return canvas.toDataURL();
}

/**
 * A page as it stands, without the journeys in `leaveOut`, as a PNG. A drawing used as a picture can reach
 * nothing outside itself, so its colours, letters and flags are put into it first. A flag that cannot be
 * read leaves its country's two letters.
 */
export async function pagePicture(page: SVGSVGElement, leaveOut: ReadonlySet<string>): Promise<Blob> {
  const copy = page.cloneNode(true) as SVGSVGElement;
  for (const sticker of copy.querySelectorAll<SVGElement>('[data-journey]')) if (leaveOut.has(sticker.dataset.journey!)) sticker.remove();
  copy.querySelectorAll('.passport-ring').forEach(ring => ring.remove());

  const style = getComputedStyle(page);
  const named = new Set([...copy.outerHTML.matchAll(/var\((--[\w-]+)\)/g)].map(match => match[1]!));
  for (const name of named) copy.style.setProperty(name, style.getPropertyValue(name));
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', String(PAGE.width * SCALE));
  copy.setAttribute('height', String(PAGE.height * SCALE));

  const letters = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  const [font] = await Promise.all([
    asData(spaceMono).catch(() => null),
    ...[...copy.querySelectorAll('image')].map(async image => {
      try { image.setAttribute('href', await flagData(image.getAttribute('href')!)); } catch { image.remove(); }
    }),
  ]);
  if (font) letters.textContent = `@font-face{font-family:"Space Mono";src:url(${font})}`;
  copy.prepend(letters);

  const picture = await loaded(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`);
  const canvas = Object.assign(document.createElement('canvas'), { width: PAGE.width * SCALE, height: PAGE.height * SCALE });
  const pen = canvas.getContext('2d')!;
  const draw = () => {
    pen.fillStyle = `hsl(${style.getPropertyValue('--card')})`;
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  };
  draw();
  // Safari draws once before the letters and flags inside have been read.
  await new Promise(resolve => setTimeout(resolve, 150));
  draw();
  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('no picture'))), 'image/png'));
}
