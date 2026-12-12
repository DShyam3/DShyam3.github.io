import { projectToGlobe, type GlobeView } from './globeProjection';
import type { UnitVector } from './hexMapData';

// NOAA fractional-year approximation, https://gml.noaa.gov/grad/solcalc/solareqns.PDF
export function sunDirection(time: number): UnitVector {
    const year = new Date(time).getUTCFullYear();
    const start = Date.UTC(year, 0);
    const angle = 2 * Math.PI * (time - start - 43200000) / (Date.UTC(year + 1, 0) - start);
    const { cos, sin } = Math;
    const correction = 229.18 * (0.000075 + 0.001868 * cos(angle) - 0.032077 * sin(angle)
        - 0.014615 * cos(2 * angle) - 0.040849 * sin(2 * angle));
    const lat = 0.006918 - 0.399912 * cos(angle) + 0.070257 * sin(angle)
        - 0.006758 * cos(2 * angle) + 0.000907 * sin(2 * angle)
        - 0.002697 * cos(3 * angle) + 0.00148 * sin(3 * angle);
    const lon = Math.PI * (1 - ((time / 60000) % 1440 + correction) / 720);
    return { ux: cos(lat) * sin(lon), uy: -sin(lat), uz: cos(lat) * cos(lon) };
}

export function shadeGlobe(ctx: CanvasRenderingContext2D, view: GlobeView, cities: (UnitVector & { name?: string })[], showNames: boolean) {
    const sun = sunDirection(Date.now());
    const { x, y, z } = projectToGlobe(view, sun);
    const { width, height, radius: r } = view;
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(Math.atan2(y - height / 2, x - width / 2));
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();
    // A projected great circle is an ellipse. Feather its visible half across twilight.
    ctx.fillStyle = '#050b1b';
    ctx.globalAlpha = 0.062 * view.progress;
    const twilight = r * 0.1 * Math.sqrt(Math.max(0, 1 - z * z));
    for (let i = -9; i <= 9; i++) {
        const offset = twilight * i / 9;
        ctx.beginPath();
        ctx.ellipse(offset, 0, Math.abs(z) * r, r, 0, -Math.PI / 2, Math.PI / 2, z > 0);
        ctx.lineTo(-r * 1.2, r);
        ctx.lineTo(-r * 1.2, -r);
        ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.font = 'bold 12px system-ui';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#101624';
    const labels: { left: number; right: number; y: number; name: string; color: string; alpha: number }[] = [];
    for (const city of cities) {
        const point = projectToGlobe(view, city);
        if (point.z <= 0 || point.x < 0 || point.x > width || point.y < 0 || point.y > height) continue;
        const daylight = city.ux * sun.ux + city.uy * sun.uy + city.uz * sun.uz;
        ctx.globalAlpha = view.progress * Math.min(1, point.z * 5);
        ctx.fillStyle = daylight > 0 ? '#fff' : '#ffe3a5';
        ctx.beginPath();
        ctx.arc(point.x, point.y, 1.9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fill();
        if (!showNames || !city.name || labels.length >= 8 || point.z < 0.25) continue;
        const y = point.y - 8;
        const half = ctx.measureText(city.name).width / 2;
        const left = point.x - half;
        const right = point.x + half;
        if (left < 4 || right > width - 4 || y < 14) continue;
        if (labels.some(l => Math.abs(l.y - y) < 28 && left < l.right + 12 && right > l.left - 12)) continue;
        labels.push({ left, right, y, name: city.name, color: ctx.fillStyle, alpha: ctx.globalAlpha });
    }
    // A nearby city's marker must never obscure an earlier label.
    for (const { left, y, name, color, alpha } of labels) {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.strokeText(name, left, y);
        ctx.fillText(name, left, y);
    }
    ctx.restore();
}
