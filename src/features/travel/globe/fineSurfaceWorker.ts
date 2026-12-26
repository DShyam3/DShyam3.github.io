/// <reference lib="webworker" />
import type { FineSurfacePixels, GeographicLook } from './loadMapSurface';

const scope = self as unknown as DedicatedWorkerGlobalScope;

async function readHemisphere(look: GeographicLook, side: string): Promise<FineSurfacePixels> {
    const src = new URL(`/data/surface-${look}-${side}.png`, scope.location.origin).href;
    const response = await fetch(src);
    if (!response.ok) throw new Error('Could not load map imagery');
    const bitmap = await createImageBitmap(await response.blob());
    try {
        const { width, height } = bitmap;
        const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Could not read map imagery');
        ctx.drawImage(bitmap, 0, 0);
        return { src, width, height, pixels: ctx.getImageData(0, 0, width, height).data };
    } finally {
        bitmap.close();
    }
}

scope.onmessage = async ({ data: look }: MessageEvent<GeographicLook>) => {
    try {
        const west = await readHemisphere(look, 'west');
        const east = await readHemisphere(look, 'east');
        scope.postMessage([west, east], [west.pixels.buffer, east.pixels.buffer]);
    } catch {
        scope.postMessage(null);
    }
};
