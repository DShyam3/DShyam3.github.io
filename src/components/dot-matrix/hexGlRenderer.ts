import type { MapProjection } from '@/lib/mapProjections';
import { projectToGlobe, type GlobeView } from './globeProjection';
import { countryStyleIndex, type HexPatchData } from './hexMapData';
import { CELL_STYLE } from './globeHelpers';
import { surfaceRows } from './surfaceColors';
import type { FineSurfaceImage } from './loadMapSurface';
import type { ShownRes } from './hexLevels';

/**
 * Draws the hex map's cells and borders with WebGL2.
 *
 * The canvas 2D version rebuilt a path of ~45,000 points every frame, one
 * native call per point, and spent ~40ms doing it -- the globe ran at 9-18fps
 * and kept the page busy whenever it was on screen. Here every cell and
 * border is uploaded once, in both projections, and a frame sends only the
 * turn, the zoom and how far the morph has got. The vertex shader places each
 * point on the globe and on the flat map and mixes the two, which is the same
 * arithmetic the 2D path does per point, moved onto the GPU.
 *
 * What a cell looks like (its colour and how far it is inset) is one byte
 * per cell in a small texture, rewritten when the visited set, the hover or
 * the selection changes, rather than per frame.
 *
 * Cells come in patches: the base level is one, and the finer levels are
 * cut into many, each uploaded once when it first comes on screen and kept.
 * A frame draws whichever patches it is given, each at its own opacity, so
 * one level can fade into the next.
 */

export interface HexGlPalette {
    /** One RGBA colour per cell style, straight alpha, 0-1. */
    colors: Float32Array;
    /** How far each style's hex is drawn towards its corners, 0-1. */
    scales: Float32Array;
    /**
     * The ground every land cell sits on, straight RGBA: drawn first, edge to
     * edge, so land is solid under the hexes and the sea shows only at sea.
     */
    land?: Float32Array;
    /** The overview atlas, optional full-resolution hemispheres, and live slippy-tile atlas. */
    surface?: {
        image: HTMLImageElement;
        fineImages?: readonly [FineSurfaceImage, FineSurfaceImage];
        tileAtlas?: {
            canvas: HTMLCanvasElement;
            bounds: readonly [number, number, number, number];
            version: number;
            streetMode?: boolean;
        };
        styleMode?: number;
        raster: ImageData;
        colors: readonly string[];
        zoom: number;
    };
}

export interface HexGlBorders {
    visited: ReadonlySet<string>;
    accent: readonly [number, number, number];
    /** 1 for white, 0 for black. */
    shade: number;
    alpha: number;
    /** Half the stroke width asked for, in CSS pixels. */
    halfWidth: number;
}

/** One patch to draw this frame, and how opaque. */
export interface HexGlDraw {
    key: string;
    alpha: number;
    /**
     * Opacity for destination-over (`u_base` / `surface`) and `gl.MAX` border
     * passes. When cross-fading, the incoming patch uses `backdropAlpha = 1`
     * and the outgoing patch uses `backdropAlpha = 0` so borders and `u_base`
     * land never double up or bleed ocean while the hex cells morph smoothly.
     */
    backdropAlpha?: number;
    /** Per-draw hex radius multiplier (`1` at rest; `< 1` while blooming in during a level transition). */
    morph?: number;
}

export interface HexGlRenderer {
    /** Uploads a patch's cells and borders. A key already held is replaced. */
    addPatch(key: string, data: HexPatchData, resolution?: ShownRes): void;
    hasPatch(key: string): boolean;
    removePatch(key: string): void;
    /** One style byte per cell of the patch, in its cell order. */
    setPatchStyles(key: string, styles: Uint8Array): void;
    /** Returns true while fine imagery needs another frame to finish uploading. */
    render(view: GlobeView, palette: HexGlPalette, borders: HexGlBorders, draws: readonly HexGlDraw[]): boolean;
    dispose(): void;
}

/** Texels per row of the style texture; a cell's slot is `(index % width, index / width)`. */
const STYLE_TEX_WIDTH = 256;

const SHARED_GLSL = `#version 300 es
precision highp float;
uniform vec2 u_view;
uniform float u_radius;
uniform vec4 u_turn;
uniform vec4 u_flat;
uniform float u_progress;
uniform float u_alpha;

vec3 globe(vec3 p) {
    vec3 s = p * u_radius;
    float xRot = s.x * u_turn.x - s.z * u_turn.y;
    float zRot = s.x * u_turn.y + s.z * u_turn.x;
    float yTilt = s.y * u_turn.z - zRot * u_turn.w;
    float zTilt = s.y * u_turn.w + zRot * u_turn.z;
    return vec3(u_view * 0.5 + vec2(xRot, yTilt), zTilt / u_radius);
}

vec2 flatMap(vec2 n) {
    return n * u_flat.xy + u_flat.zw;
}

vec4 toClip(vec2 p) {
    vec2 c = p / u_view * 2.0 - 1.0;
    return vec4(c.x, -c.y, 0.0, 1.0);
}

const vec4 CULLED = vec4(2.0, 2.0, 2.0, 1.0);
`;

const hexVertex = (styleCount: number) => `${SHARED_GLSL}
in vec3 a_c3;
in vec2 a_c2;
in vec3 a_v3;
in vec2 a_v2;
in vec3 a_meta;
uniform sampler2D u_style;
uniform sampler2D u_surface;
uniform sampler2D u_surfaceWest;
uniform sampler2D u_surfaceEast;
uniform bool u_detailTiles;
uniform sampler2D u_tileAtlas;
uniform vec4 u_tileBounds;
uniform float u_streetMode;
uniform int u_styleMode;
uniform vec2 u_surfaceRows;
uniform float u_surfaceZoom;
uniform float u_morph;
uniform vec4 u_colors[${styleCount}];
uniform float u_scales[${styleCount}];
// The land pass: every cell full size, a little over, in one colour.
uniform float u_base;
uniform vec4 u_land;
out vec4 v_color;
out vec2 v_tileUv;
out vec2 v_bevelDir;
out float v_hasTile;
out float v_rim;
flat out int v_mark;

vec2 mercatorTileUv(vec3 u, vec4 bounds) {
    const float PI = 3.14159265359;
    const float MAX_LAT = 1.4844222297;
    const float ATLAS_TILES = 6.0;
    float lon = atan(u.x, u.z);
    float lat = clamp(-asin(clamp(u.y, -1.0, 1.0)), -MAX_LAT, MAX_LAT);
    float n = exp2(bounds.x);
    float tx = (lon / (2.0 * PI) + 0.5) * n;
    float s = sin(lat);
    float ty = (0.5 - log((1.0 + s) / (1.0 - s)) / (4.0 * PI)) * n;
    float dx = bounds.w >= n - 0.01 ? clamp(tx, 0.0, bounds.w) : mod(tx - bounds.y + n * 4.0, n);
    if (bounds.w < n - 0.01 && dx > n * 0.5) dx -= n;
    float dy = ty - bounds.z;
    if (dx < 0.0 || dx > bounds.w || dy < 0.0 || dy > bounds.w) return vec2(-1.0);
    return vec2(dx / ATLAS_TILES, dy / ATLAS_TILES);
}

vec3 terrariumToHypsometric(vec3 rgb) {
    // AWS Terrarium DEM encoding: metres = (R * 256 + G + B / 256) - 32768 (with R,G,B in 0..255).
    float m = max(0.0, (rgb.r * 65280.0 + rgb.g * 255.0 + rgb.b) - 32768.0);
    // Exact 8-band hypsometric ramp from scripts/generate-map-surfaces.mjs, smoothly interpolated
    // so zoomed-in 6km..1km hexes match the global topographic palette with zero white map background or text speckles.
    const vec3 c0 = vec3(0.620, 0.682, 0.514); // < 100 m: Lowland (#9eae83)
    const vec3 c1 = vec3(0.725, 0.776, 0.580); // 100-250 m: Rolling plain (#b9c694)
    const vec3 c2 = vec3(0.839, 0.816, 0.608); // 250-500 m: Upland (#d6d09b)
    const vec3 c3 = vec3(0.906, 0.792, 0.557); // 500-1000 m: Foothills (#e7ca8e)
    const vec3 c4 = vec3(0.843, 0.678, 0.475); // 1000-1800 m: Montane (#d7ad79)
    const vec3 c5 = vec3(0.710, 0.549, 0.416); // 1800-2800 m: High ridge (#b58c6a)
    const vec3 c6 = vec3(0.843, 0.808, 0.753); // 2800-4000 m: Alpine rock (#d7cec0)
    const vec3 c7 = vec3(0.953, 0.929, 0.878); // 4000 m+: Summit snow (#f3ede0)
    if (m < 100.0) return mix(c0, c1, smoothstep(15.0, 100.0, m));
    if (m < 250.0) return mix(c1, c2, (m - 100.0) / 150.0);
    if (m < 500.0) return mix(c2, c3, (m - 250.0) / 250.0);
    if (m < 1000.0) return mix(c3, c4, (m - 500.0) / 500.0);
    if (m < 1800.0) return mix(c4, c5, (m - 1000.0) / 800.0);
    if (m < 2800.0) return mix(c5, c6, (m - 1800.0) / 1000.0);
    return mix(c6, c7, clamp((m - 2800.0) / 1400.0, 0.0, 1.0));
}

vec3 gradeVertexTerrain(vec3 raw, int mode, float latSin) {
    float l = dot(raw, vec3(0.299, 0.587, 0.114));
    if (mode == 4) {
        // Night lights fallback base: deep nocturnal navy continent.
        return vec3(0.035, 0.065, 0.13) + raw * 0.14;
    }
    if (mode == 5) {
        // Tactical recon (acme-military.pages.dev): ultraviolet/indigo radar console with emerald canopy & ridge glow.
        float canopy = clamp((raw.g - raw.r * 0.8) * 2.5, 0.0, 1.0);
        vec3 uvBase = mix(vec3(0.11, 0.05, 0.24), vec3(0.32, 0.17, 0.58), smoothstep(0.15, 0.78, l));
        return mix(uvBase, vec3(0.08, 0.55, 0.42), canopy * 0.55);
    }
    if (mode == 6) {
        // Military staff (map.army): high-contrast alpine survey paper base.
        return mix(vec3(0.76, 0.83, 0.75), vec3(0.95, 0.96, 0.93), smoothstep(0.2, 0.75, l));
    }
    if (mode == 7) {
        // Vintage atlas: rich 19th-century antique ochre/amber parchment (distinct from Classic cream).
        return mix(vec3(0.45, 0.31, 0.17), vec3(0.84, 0.71, 0.49), smoothstep(0.12, 0.85, l));
    }
    if (mode == 8) {
        // Blueprint cyanotype: Prussian drafting blue with technical chalk elevation wash.
        return mix(vec3(0.06, 0.21, 0.36), vec3(0.22, 0.54, 0.78), smoothstep(0.1, 0.88, l));
    }
    if (mode == 9) {
        // Tabletop realms (Catan / Civ board-game biomes): quantize into saturated painted board-game tiles.
        float absLat = abs(latSin);
        float greenness = raw.g - max(raw.r, raw.b) * 0.82;
        float dryness = (raw.r + raw.g) * 0.5 - raw.b;
        if (absLat > 0.86 || (l > 0.76 && raw.b > 0.70)) {
            return vec3(0.92, 0.96, 1.0); // Glacier / Snow tile
        }
        if (l < 0.24) {
            return vec3(0.13, 0.44, 0.23); // Deep Pine Forest tile
        }
        if (greenness > 0.03) {
            return l > 0.42 ? vec3(0.44, 0.74, 0.28) : vec3(0.20, 0.55, 0.25); // Lush Meadow vs Woodland tile
        }
        if (dryness > 0.13 && raw.r > 0.44) {
            return l > 0.56 ? vec3(0.93, 0.76, 0.38) : vec3(0.80, 0.53, 0.28); // Golden Wheat/Dunes vs Clay Badlands
        }
        return l > 0.50 ? vec3(0.55, 0.58, 0.62) : vec3(0.38, 0.66, 0.32); // Quarry Stone vs Highland Pasture
    }
    return raw;
}

void main() {
    vec3 centre = globe(a_c3);
    v_rim = a_meta.y;
    v_mark = 0;
    v_tileUv = vec2(0.0);
    v_hasTile = 0.0;
    if ((centre.z < 0.0 && u_progress > 0.85) || u_progress < a_meta.z) {
        gl_Position = CULLED;
        v_color = vec4(0.0);
        v_bevelDir = vec2(0.0);
        return;
    }
    int index = int(a_meta.x + 0.5);
    int style = int(texelFetch(u_style, ivec2(index % ${STYLE_TEX_WIDTH}, index / ${STYLE_TEX_WIDTH}), 0).r * 255.0 + 0.5);
    vec2 c = mix(flatMap(a_c2), centre.xy, u_progress);
    vec2 v = mix(flatMap(a_v2), globe(a_v3).xy, u_progress);
    vec2 rawDelta = v - c;
    float rawLen = length(rawDelta);
    v_bevelDir = rawLen > 1e-4 ? (rawDelta / rawLen) * a_meta.y : vec2(0.0);
    float scale = u_base > 0.5 ? 1.04 : (u_surfaceZoom > 0.0 ? 1.0 : (u_scales[style] * u_morph));
    vec2 p = c + rawDelta * (scale * a_meta.y);
    float opacity = (1.0 - u_progress) + max(0.1, 0.45 + 0.55 * centre.z) * u_progress;
    vec4 color = u_base > 0.5 ? u_land : u_colors[style];
    if (u_surfaceZoom > 0.0) {
        // Geography follows the cell through rotation, a projection change and the morph.
        const float PI = 3.14159265359;
        vec2 uv = vec2(atan(a_c3.x, a_c3.z) / (2.0 * PI), asin(clamp(a_c3.y, -1.0, 1.0)) / PI) + 0.5;
        vec3 terrain;
        if (u_surfaceRows.y == 0.0) {
            uv.x = fract(uv.x);
            bool east = uv.x >= 0.5;
            uv.x = fract(uv.x * 2.0);
            terrain = east ? textureLod(u_surfaceEast, uv, 0.0).rgb : textureLod(u_surfaceWest, uv, 0.0).rgb;
        } else {
            float row = clamp(floor(uv.y * u_surfaceRows.y), 0.0, u_surfaceRows.y - 1.0);
            uv.y = (u_surfaceRows.x + row + 0.5) / float(textureSize(u_surface, 0).y);
            terrain = textureLod(u_surface, uv, 0.0).rgb;
        }
        // Stream tiles while the new patches build. Only the fine cells sample them.
        if (u_tileBounds.w > 0.0 && (u_streetMode > 0.5 || u_detailTiles)) {
            vec2 cTileUv = mercatorTileUv(a_c3, u_tileBounds);
            float maxUv = u_tileBounds.w / 6.0;
            if (cTileUv.x >= 0.0 && cTileUv.x <= maxUv && cTileUv.y >= 0.0 && cTileUv.y <= maxUv) {
                if (u_streetMode > 0.5) {
                    vec3 vUnit = normalize(mix(a_c3, a_v3, a_meta.y));
                    v_tileUv = mercatorTileUv(vUnit, u_tileBounds);
                    v_hasTile = style == ${CELL_STYLE.selected} ? 0.0 : (style == ${CELL_STYLE.unvisitedHovered} ? 2.0 : 1.0);
                } else {
                    vec4 tile = textureLod(u_tileAtlas, cTileUv, 0.0);
                    vec3 tileRgb = u_styleMode == 1 ? terrariumToHypsometric(tile.rgb) : tile.rgb;
                    // Smoothly feather the outer 5% of the tile window into the background hemisphere texture.
                    vec2 edgeDist = min(cTileUv, maxUv - cTileUv);
                    float feather = smoothstep(0.0, 0.05 * maxUv, min(edgeDist.x, edgeDist.y));
                    terrain = mix(terrain, tileRgb, tile.a * feather);
                    if (u_styleMode == 2 && style != ${CELL_STYLE.selected}) {
                        // In Satellite mosaic at deep zoom (6 km -> 1 km), also pass per-vertex tile UV so large hexes
                        // smoothly reveal crisp satellite imagery inside each hex cell as you zoom in.
                        vec3 vUnit = normalize(mix(a_c3, a_v3, a_meta.y));
                        v_tileUv = mercatorTileUv(vUnit, u_tileBounds);
                        v_hasTile = style == ${CELL_STYLE.unvisitedHovered} ? 2.0 : 1.0;
                    }
                }
            }
        }
        terrain = gradeVertexTerrain(terrain, u_styleMode, a_c3.y);
        if (style == ${CELL_STYLE.unvisitedHovered}) {
            terrain = mix(terrain, vec3(1.0), 0.32);
        }
        if (style == ${CELL_STYLE.city}) v_mark = 1;
        if (style == ${CELL_STYLE.cityHovered}) v_mark = 2;
        if (style != ${CELL_STYLE.selected}) color = vec4(terrain, 1.0);
        // Shade land towards the limb without letting water show through it.
        color.rgb *= mix(0.65, 1.0, opacity);
        opacity = 1.0;
    }
    float alpha = color.a * opacity * u_alpha;
    v_color = vec4(color.rgb * alpha, alpha);
    gl_Position = toClip(p);
}
`;

const HEX_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
in vec4 v_color;
in vec2 v_tileUv;
in vec2 v_bevelDir;
in float v_hasTile;
in float v_rim;
flat in int v_mark;
uniform sampler2D u_tileAtlas;
uniform vec4 u_tileBounds;
uniform int u_styleMode;
uniform float u_surfaceZoom;
uniform float u_dpr;
out vec4 o_color;

float decodeTerrarium(vec3 rgb) {
    return (rgb.r * 65280.0 + rgb.g * 255.0 + rgb.b) - 32768.0;
}

vec3 drainedEarthRamp(float m) {
    // Drained-ocean planetary crust palette from Mariana Trench (-10,000 m) to Himalayan peaks (+6,000 m).
    const vec3 trench   = vec3(0.118, 0.106, 0.114); // -9000 m: volcanic basalt
    const vec3 abyssal  = vec3(0.227, 0.212, 0.204); // -5200 m: abyssal silt
    const vec3 ridge    = vec3(0.412, 0.369, 0.325); // -2800 m: mid-ocean ridge & seamounts
    const vec3 slope    = vec3(0.569, 0.486, 0.388); // -900 m:  continental slope
    const vec3 shelf    = vec3(0.737, 0.667, 0.545); // -100 m:  exposed limestone shelf
    const vec3 lowland  = vec3(0.643, 0.616, 0.490); // +50 m:   dry coastal basin
    const vec3 upland   = vec3(0.776, 0.671, 0.494); // +1100 m: sandstone plateau
    const vec3 mountain = vec3(0.612, 0.451, 0.337); // +2800 m: alpine rock
    const vec3 summit   = vec3(0.910, 0.878, 0.816); // +5000 m: high peaks
    if (m < -5200.0) return mix(trench, abyssal, smoothstep(-9000.0, -5200.0, m));
    if (m < -2800.0) return mix(abyssal, ridge, (m + 5200.0) / 2400.0);
    if (m < -900.0)  return mix(ridge, slope, (m + 2800.0) / 1900.0);
    if (m < -80.0)   return mix(slope, shelf, (m + 900.0) / 820.0);
    if (m < 20.0)    return mix(shelf, lowland, (m + 80.0) / 100.0);
    if (m < 1100.0)  return mix(lowland, upland, (m - 20.0) / 1080.0);
    if (m < 2800.0)  return mix(upland, mountain, (m - 1100.0) / 1700.0);
    return mix(mountain, summit, clamp((m - 2800.0) / 2200.0, 0.0, 1.0));
}

vec3 sampleDrainedRelief(sampler2D atlas, vec2 uv, vec4 bounds) {
    const float ATLAS_PX = 1536.0;
    const float HALF_TEXEL = 0.5 / ATLAS_PX;
    const float STEP = 1.0 / ATLAS_PX;
    float maxUv = bounds.w / 6.0;
    vec2 lo = vec2(HALF_TEXEL);
    vec2 hi = vec2(max(HALF_TEXEL, maxUv - HALF_TEXEL));
    vec2 cUv = clamp(uv, lo, hi);
    vec4 center = texture(atlas, cUv);
    float hC = decodeTerrarium(center.rgb);
    float hL = decodeTerrarium(texture(atlas, clamp(cUv - vec2(STEP, 0.0), lo, hi)).rgb);
    float hR = decodeTerrarium(texture(atlas, clamp(cUv + vec2(STEP, 0.0), lo, hi)).rgb);
    float hU = decodeTerrarium(texture(atlas, clamp(cUv - vec2(0.0, STEP), lo, hi)).rgb);
    float hD = decodeTerrarium(texture(atlas, clamp(cUv + vec2(0.0, STEP), lo, hi)).rgb);
    float metersPerPx = 156543.0 / exp2(bounds.x);
    float exag = mix(28.0, 2.5, clamp((bounds.x - 2.0) / 10.0, 0.0, 1.0));
    float slopeScale = exag / (2.0 * metersPerPx);
    vec3 nrm = normalize(vec3(-(hR - hL) * slopeScale, -(hD - hU) * slopeScale, 1.0));
    vec3 lightDir = normalize(vec3(-0.62, -0.55, 0.56));
    float diff = max(0.0, dot(nrm, lightDir));
    float shade = clamp(0.38 + 0.96 * diff, 0.28, 1.32);
    return clamp(drainedEarthRamp(hC) * shade, 0.0, 1.0);
}

vec3 gradeFragmentTile(vec3 raw, int mode, float zoomLevel, vec2 fragCoord) {
    float l = dot(raw, vec3(0.299, 0.587, 0.114));
    if (mode == 4) {
        // Night lights: z <= 8 is NASA VIIRS Black Marble radiance; z > 8 is inverted OSM street filaments!
        if (zoomLevel <= 8.5) {
            float glow = pow(clamp(l * 1.35, 0.0, 1.0), 1.25);
            vec3 nightBase = vec3(0.035, 0.065, 0.13);
            vec3 sodium = mix(vec3(1.0, 0.62, 0.18), vec3(1.0, 0.95, 0.75), smoothstep(0.45, 0.95, l));
            return nightBase + sodium * glow * 1.45;
        } else {
            // At deep street zoom (z > 8), invert OSM road casements/labels into glowing golden city-light filaments.
            float inv = clamp(1.0 - l, 0.0, 1.0);
            float roadFilament = smoothstep(0.12, 0.58, inv);
            vec3 nightBase = vec3(0.035, 0.065, 0.12) + vec3(0.05, 0.09, 0.16) * (1.0 - roadFilament);
            vec3 gold = mix(vec3(1.0, 0.58, 0.16), vec3(1.0, 0.92, 0.68), smoothstep(0.35, 0.85, inv));
            return mix(nightBase, gold, roadFilament * 0.92);
        }
    }
    if (mode == 5) {
        // Tactical recon (acme-military.pages.dev): invert OpenTopoMap contours/roads into neon ultraviolet & phosphor-emerald radar vectors.
        float ink = smoothstep(0.08, 0.65, 1.0 - l);
        float forest = clamp((raw.g - max(raw.r, raw.b) * 0.85) * 3.0, 0.0, 1.0);
        float contourHue = clamp((raw.r - raw.b) * 2.5, 0.0, 1.0);
        vec3 radarBg = mix(vec3(0.08, 0.04, 0.18), vec3(0.17, 0.09, 0.34), l);
        radarBg = mix(radarBg, vec3(0.06, 0.28, 0.24), forest * 0.7);
        vec3 vectorGlow = mix(vec3(0.58, 0.36, 0.98), vec3(0.15, 0.96, 0.68), contourHue * 0.6 + forest * 0.4);
        vec3 consoleCol = mix(radarBg, vectorGlow, ink * 0.92);
        float scanline = 1.0 - 0.10 * step(0.5, fract(fragCoord.y / 2.5));
        return consoleCol * scanline;
    }
    if (mode == 6) {
        // Military staff (map.army): crisp alpine topographic survey with heightened ink contours.
        return clamp((raw - 0.5) * 1.28 + 0.52, 0.0, 1.0);
    }
    if (mode == 7) {
        // Classic (light theme): 19th-century copperplate sepia engraving on warm antique ochre-parchment with paper grain.
        float ink = smoothstep(0.06, 0.52, 1.0 - l);
        vec3 vellum = mix(vec3(0.75, 0.62, 0.42), vec3(0.86, 0.75, 0.54), smoothstep(0.3, 0.95, l));
        vec3 umberInk = vec3(0.20, 0.11, 0.05);
        vec3 engraved = mix(vellum, umberInk, ink * 0.88);
        float redInk = clamp(raw.r - raw.g * 0.6 - raw.b * 0.5, 0.0, 1.0);
        engraved = mix(engraved, vec3(0.62, 0.20, 0.12), redInk * 0.75);
        float grain = fract(sin(dot(floor(fragCoord), vec2(12.9898, 78.233))) * 43758.5453);
        return clamp(engraved + (grain - 0.5) * 0.035, 0.0, 1.0);
    }
    if (mode == 8) {
        // Classic (dark theme): Prussian cyanotype blueprint with chalk-white drafting ink.
        float ink = smoothstep(0.05, 0.55, 1.0 - l);
        vec3 prussian = vec3(0.05, 0.20, 0.35);
        vec3 cyanWash = vec3(0.13, 0.40, 0.64);
        vec3 chalk = vec3(0.92, 0.97, 1.0);
        return mix(mix(prussian, cyanWash, l * 0.45), chalk, ink * 0.92);
    }
    return raw;
}

void main() {
    o_color = v_color;
    if (u_surfaceZoom <= 0.0) return;
    // The fan is 0 at its centre and 1 all along every edge. Its gradient
    // converts that fraction into CSS pixels, including at the globe's limb.
    float apothem = 1.0 / max(length(vec2(dFdx(v_rim), dFdy(v_rim))) * u_dpr, 0.0001);
    float edge = (1.0 - v_rim) * apothem;
    float maxUv = u_tileBounds.w / 6.0;
    if (v_hasTile > 0.5 && v_tileUv.x >= 0.0 && v_tileUv.x <= maxUv && v_tileUv.y >= 0.0 && v_tileUv.y <= maxUv) {
        vec4 tile = texture(u_tileAtlas, v_tileUv);
        vec3 graded = u_styleMode == 10
            ? sampleDrainedRelief(u_tileAtlas, v_tileUv, u_tileBounds)
            : gradeFragmentTile(tile.rgb, u_styleMode, u_tileBounds.x, gl_FragCoord.xy / max(u_dpr, 1.0));
        if (v_hasTile > 1.5) graded = mix(graded, vec3(1.0), 0.25);
        // In Satellite mosaic (mode == 2), smoothly transition from discrete per-hex mosaic colours
        // into crisp per-fragment satellite imagery as hexes grow past ~6px on screen.
        float detailMix = u_styleMode == 2 ? smoothstep(4.5, 11.0, apothem) : 1.0;
        vec2 edgeDist = min(v_tileUv, maxUv - v_tileUv);
        float feather = smoothstep(0.0, 0.04 * maxUv, min(edgeDist.x, edgeDist.y));
        o_color.rgb = mix(o_color.rgb, graded * v_color.a, tile.a * detailMix * feather);
    } else if (u_styleMode == 5) {
        // Tactical recon scanline even when outside tile bounds
        vec2 fc = gl_FragCoord.xy / max(u_dpr, 1.0);
        float scanline = 1.0 - 0.10 * step(0.5, fract(fc.y / 2.5));
        o_color.rgb *= scanline;
    }
    if (u_styleMode == 9) {
        // Tabletop realms: 3D physical board-game tile bevel (top-left highlight, bottom-right shadow) + recessed groove.
        float lightDir = dot(v_bevelDir, normalize(vec2(-0.7, -0.7)));
        float bevelZone = (1.0 - smoothstep(0.5, 3.2, edge)) * smoothstep(1.8, 4.5, apothem);
        o_color.rgb += lightDir * 0.22 * bevelZone * v_color.a;
        float innerLip = smoothstep(1.0, 2.0, edge) * (1.0 - smoothstep(2.0, 3.6, edge)) * smoothstep(3.0, 7.0, apothem);
        o_color.rgb += 0.08 * innerLip * v_color.a;
    }
    float seamStrength = u_styleMode == 8 ? -0.38 : (u_styleMode == 9 ? 0.52 : (u_styleMode == 2 ? 0.26 : (v_hasTile > 0.5 ? 0.18 : 0.24)));
    float seam = (1.0 - smoothstep(0.0, u_styleMode == 9 ? 1.05 : 0.60, edge)) * smoothstep(1.0, 4.0, apothem);
    if (seamStrength < 0.0) {
        // Blueprint mode draws crisp chalk-white hex drafting seams instead of dark seams.
        o_color.rgb = mix(o_color.rgb, vec3(0.88, 0.95, 1.0) * v_color.a, (-seamStrength) * seam);
    } else {
        o_color.rgb *= 1.0 - seamStrength * seam;
    }
    if (v_mark != 0) {
        vec3 accent = u_styleMode == 4
            ? (v_mark == 1 ? vec3(0.22, 0.89, 0.97) : vec3(0.62, 0.96, 1.0))
            : u_styleMode == 6
                ? (v_mark == 1 ? vec3(0.18, 0.62, 0.92) : vec3(0.45, 0.78, 0.98))
                : u_styleMode == 7
                    ? (v_mark == 1 ? vec3(0.72, 0.16, 0.13) : vec3(0.86, 0.28, 0.22))
                    : u_styleMode == 9
                        ? (v_mark == 1 ? vec3(1.0, 0.77, 0.18) : vec3(1.0, 0.88, 0.48))
                        : (v_mark == 1 ? vec3(1.0, 0.341, 0.122) : vec3(1.0, 0.549, 0.376));
        vec3 keyline = u_styleMode == 6 ? vec3(0.06, 0.12, 0.18) : vec3(0.333, 0.145, 0.098);
        if (u_styleMode == 5) {
            // Tactical recon (acme-military.pages.dev): radial FLIR thermal heat bloom + core beacon.
            float heat = exp(-v_rim * v_rim * 2.2);
            vec3 thermal = mix(vec3(1.0, 0.28, 0.08), vec3(1.0, 0.92, 0.55), smoothstep(0.35, 0.95, heat));
            o_color.rgb = mix(o_color.rgb, thermal * v_color.a, clamp(heat * 0.92, 0.0, 1.0));
        }
        vec3 ring = mix(keyline, accent, smoothstep(0.3, 0.8, edge));
        float inside = smoothstep(1.8, 2.3, edge);
        float detailed = step(3.0, u_surfaceZoom) * smoothstep(3.5, 4.5, apothem);
        vec3 outlined = mix(ring * v_color.a, o_color.rgb, inside);
        o_color.rgb = mix(accent * v_color.a, outlined, detailed);
    }
}
`;

const BORDER_VERTEX = `${SHARED_GLSL}
in vec3 a_p1;
in vec3 a_p2;
in vec2 a_f1;
in vec2 a_f2;
in vec3 a_meta;
in vec2 a_countries;
uniform sampler2D u_visitedCountries;
uniform vec2 u_halfWidths;
uniform vec4 u_neutral;
uniform vec4 u_accent;
flat out vec4 v_borderColor;

void main() {
    vec3 g1 = globe(a_p1);
    vec3 g2 = globe(a_p2);
    v_borderColor = vec4(0.0);
    if (u_progress < a_meta.z || (u_progress > 0.5 && g1.z < 0.0 && g2.z < 0.0)) {
        gl_Position = CULLED;
        return;
    }
    vec2 s1 = mix(flatMap(a_f1), g1.xy, u_progress);
    vec2 s2 = mix(flatMap(a_f2), g2.xy, u_progress);
    vec2 d = s2 - s1;
    float len = length(d);
    vec2 along = len > 1e-4 ? d / len : vec2(0.0);
    vec2 normal = vec2(-along.y, along.x);
    float visited = max(texelFetch(u_visitedCountries, ivec2(int(a_countries.x), 0), 0).r,
                        texelFetch(u_visitedCountries, ivec2(int(a_countries.y), 0), 0).r);
    float halfWidth = mix(u_halfWidths.x, u_halfWidths.y, visited);
    vec4 color = mix(u_neutral, u_accent, visited);
    float alpha = color.a * u_alpha;
    v_borderColor = vec4(color.rgb * alpha, alpha);
    // Extend the thicker segments into their neighbours to close the hex corner joins.
    vec2 join = along * (2.0 * a_meta.x - 1.0) * halfWidth * 0.58 * visited;
    gl_Position = toClip(mix(s1, s2, a_meta.x) + normal * a_meta.y * halfWidth + join);
}
`;

const BORDER_FRAGMENT = `#version 300 es
precision highp float;
flat in vec4 v_borderColor;
out vec4 o_color;
void main() {
    o_color = v_borderColor;
}
`;

const OCEAN_VERTEX = `${SHARED_GLSL}
in vec3 a_u3;
in vec2 a_f2;
in vec2 a_ll;
out vec2 v_ll;
out float v_z;

void main() {
    vec3 g = globe(a_u3);
    vec2 p = mix(flatMap(a_f2), g.xy, u_progress);
    v_ll = a_ll;
    v_z = g.z;
    gl_Position = toClip(p);
}
`;

const OCEAN_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_ll;
in float v_z;
uniform sampler2D u_tileAtlas;
uniform vec4 u_tileBounds;
uniform float u_progress;
out vec4 o_color;

float decodeTerrarium(vec3 rgb) {
    return (rgb.r * 65280.0 + rgb.g * 255.0 + rgb.b) - 32768.0;
}

vec3 drainedEarthRamp(float m) {
    const vec3 trench   = vec3(0.118, 0.106, 0.114);
    const vec3 abyssal  = vec3(0.227, 0.212, 0.204);
    const vec3 ridge    = vec3(0.412, 0.369, 0.325);
    const vec3 slope    = vec3(0.569, 0.486, 0.388);
    const vec3 shelf    = vec3(0.737, 0.667, 0.545);
    const vec3 lowland  = vec3(0.643, 0.616, 0.490);
    const vec3 upland   = vec3(0.776, 0.671, 0.494);
    const vec3 mountain = vec3(0.612, 0.451, 0.337);
    const vec3 summit   = vec3(0.910, 0.878, 0.816);
    if (m < -5200.0) return mix(trench, abyssal, smoothstep(-9000.0, -5200.0, m));
    if (m < -2800.0) return mix(abyssal, ridge, (m + 5200.0) / 2400.0);
    if (m < -900.0)  return mix(ridge, slope, (m + 2800.0) / 1900.0);
    if (m < -80.0)   return mix(slope, shelf, (m + 900.0) / 820.0);
    if (m < 20.0)    return mix(shelf, lowland, (m + 80.0) / 100.0);
    if (m < 1100.0)  return mix(lowland, upland, (m - 20.0) / 1080.0);
    if (m < 2800.0)  return mix(upland, mountain, (m - 1100.0) / 1700.0);
    return mix(mountain, summit, clamp((m - 2800.0) / 2200.0, 0.0, 1.0));
}

void main() {
    if (u_progress > 0.5 && v_z < 0.0) discard;
    const float PI = 3.14159265359;
    const float MAX_LAT = 1.4844222297;
    const float ATLAS_TILES = 6.0;
    const float ATLAS_PX = 1536.0;
    const float HALF_TEXEL = 0.5 / ATLAS_PX;
    const float STEP = 1.0 / ATLAS_PX;
    float lat = clamp(v_ll.y, -MAX_LAT, MAX_LAT);
    float n = exp2(u_tileBounds.x);
    float tx = (v_ll.x / (2.0 * PI) + 0.5) * n;
    float s = sin(lat);
    float ty = (0.5 - log((1.0 + s) / (1.0 - s)) / (4.0 * PI)) * n;
    float dx = u_tileBounds.w >= n - 0.01 ? clamp(tx, 0.0, u_tileBounds.w) : mod(tx - u_tileBounds.y + n * 4.0, n);
    if (u_tileBounds.w < n - 0.01 && dx > n * 0.5) dx -= n;
    float dy = ty - u_tileBounds.z;
    if (dx < 0.0 || dx > u_tileBounds.w || dy < 0.0 || dy > u_tileBounds.w) discard;
    float maxUv = u_tileBounds.w / ATLAS_TILES;
    vec2 lo = vec2(HALF_TEXEL);
    vec2 hi = vec2(max(HALF_TEXEL, maxUv - HALF_TEXEL));
    vec2 uv = clamp(vec2(dx / ATLAS_TILES, dy / ATLAS_TILES), lo, hi);
    vec4 tile = texture(u_tileAtlas, uv);
    if (tile.a <= 0.01) discard;
    float hC = decodeTerrarium(tile.rgb);
    float hL = decodeTerrarium(texture(u_tileAtlas, clamp(uv - vec2(STEP, 0.0), lo, hi)).rgb);
    float hR = decodeTerrarium(texture(u_tileAtlas, clamp(uv + vec2(STEP, 0.0), lo, hi)).rgb);
    float hU = decodeTerrarium(texture(u_tileAtlas, clamp(uv - vec2(0.0, STEP), lo, hi)).rgb);
    float hD = decodeTerrarium(texture(u_tileAtlas, clamp(uv + vec2(0.0, STEP), lo, hi)).rgb);
    float metersPerPx = 156543.0 / n;
    float exag = mix(28.0, 2.5, clamp((u_tileBounds.x - 2.0) / 10.0, 0.0, 1.0));
    float slopeScale = exag / (2.0 * metersPerPx);
    vec3 nrm = normalize(vec3(-(hR - hL) * slopeScale, -(hD - hU) * slopeScale, 1.0));
    vec3 lightDir = normalize(vec3(-0.62, -0.55, 0.56));
    float shade = clamp(0.38 + 0.96 * max(0.0, dot(nrm, lightDir)), 0.28, 1.32);
    vec3 relief = clamp(drainedEarthRamp(hC) * shade, 0.0, 1.0);
    vec2 edgeDist = min(uv, maxUv - uv);
    float feather = u_tileBounds.w >= n - 0.01 ? 1.0 : smoothstep(0.0, 0.04 * maxUv, min(edgeDist.x, edgeDist.y));
    float opacity = (1.0 - u_progress) + max(0.1, 0.45 + 0.55 * v_z) * u_progress;
    vec3 seabed = relief * mix(0.65, 1.0, opacity);
    float a = tile.a * feather;
    o_color = vec4(seabed * a, a);
}
`;

/** Attribute name and float count, in the order they sit in a vertex. */
type Layout = readonly (readonly [string, number])[];

const HEX_LAYOUT: Layout = [['a_c3', 3], ['a_c2', 2], ['a_v3', 3], ['a_v2', 2], ['a_meta', 3]];
const BORDER_LAYOUT: Layout = [['a_p1', 3], ['a_p2', 3], ['a_f1', 2], ['a_f2', 2], ['a_meta', 3], ['a_countries', 2]];
const OCEAN_LAYOUT: Layout = [['a_u3', 3], ['a_f2', 2], ['a_ll', 2]];
const stride = (layout: Layout) => layout.reduce((n, [, size]) => n + size, 0);
const HEX_STRIDE = stride(HEX_LAYOUT);
const BORDER_STRIDE = stride(BORDER_LAYOUT);
const OCEAN_STRIDE = stride(OCEAN_LAYOUT);

/** Builds a regular lon/lat mesh covering the world in both 3D sphere and 2D projected coordinates. */
export function buildOceanMeshData(
    projection: Pick<MapProjection, 'project' | 'minLat' | 'maxLat'>,
    cols = 72,
    rows = 36,
): { vertices: Float32Array; indices: Uint32Array } {
    const vertCount = (cols + 1) * (rows + 1);
    const vertices = new Float32Array(vertCount * OCEAN_STRIDE);
    let o = 0;
    for (let r = 0; r <= rows; r++) {
        const lat = projection.maxLat - (r / rows) * (projection.maxLat - projection.minLat);
        const cosLat = Math.cos(lat);
        const sinLat = Math.sin(lat);
        for (let c = 0; c <= cols; c++) {
            const lon = -Math.PI + (c / cols) * (2 * Math.PI);
            const { nx, ny } = projection.project(lon, lat);
            vertices[o++] = cosLat * Math.sin(lon);
            vertices[o++] = -sinLat;
            vertices[o++] = cosLat * Math.cos(lon);
            vertices[o++] = nx;
            vertices[o++] = ny;
            vertices[o++] = lon;
            vertices[o++] = lat;
        }
    }
    const indices = new Uint32Array(cols * rows * 6);
    let idx = 0;
    const rowStride = cols + 1;
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const i00 = r * rowStride + c;
            const i10 = i00 + 1;
            const i01 = i00 + rowStride;
            const i11 = i01 + 1;
            indices[idx++] = i00;
            indices[idx++] = i01;
            indices[idx++] = i10;
            indices[idx++] = i10;
            indices[idx++] = i01;
            indices[idx++] = i11;
        }
    }
    return { vertices, indices };
}

const SHARED_UNIFORMS = ['u_view', 'u_radius', 'u_turn', 'u_flat', 'u_progress', 'u_alpha'] as const;

interface Program {
    program: WebGLProgram;
    uniforms: Map<string, WebGLUniformLocation | null>;
}

interface Mesh {
    vao: WebGLVertexArrayObject;
    buffers: WebGLBuffer[];
    count: number;
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('createShader failed');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        throw new Error(`Shader did not compile: ${log}`);
    }
    return shader;
}

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string, layout: Layout, uniforms: readonly string[]): Program {
    const vs = compile(gl, gl.VERTEX_SHADER, vertex);
    const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
    const program = gl.createProgram();
    if (!program) throw new Error('createProgram failed');
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    layout.forEach(([name], location) => gl.bindAttribLocation(program, location, name));
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(program);
        gl.deleteProgram(program);
        throw new Error(`Program did not link: ${log}`);
    }
    const locations = new Map<string, WebGLUniformLocation | null>();
    for (const name of [...SHARED_UNIFORMS, ...uniforms]) locations.set(name, gl.getUniformLocation(program, name));
    return { program, uniforms: locations };
}

function mesh(gl: WebGL2RenderingContext, data: Float32Array, indices: Uint32Array, layout: Layout): Mesh {
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();
    if (!vao || !vbo || !ibo) throw new Error('Buffer allocation failed');
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    let offset = 0;
    const byteStride = stride(layout) * Float32Array.BYTES_PER_ELEMENT;
    layout.forEach(([, size], location) => {
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, byteStride, offset);
        offset += size * 4;
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, buffers: [vbo, ibo], count: indices.length };
}

/** Each cell as a fan: its centre, then its corners, both projections per vertex. */
function hexGeometry(patch: HexPatchData): { data: Float32Array; indices: Uint32Array } {
    const corners = patch.cornerStart[patch.count];
    const data = new Float32Array((patch.count + corners) * HEX_STRIDE);
    const indices = new Uint32Array(corners * 3);
    const { centre3, centre2, corner3, corner2, cornerStart, hide } = patch;
    let v = 0;
    let i = 0;
    for (let cell = 0; cell < patch.count; cell++) {
        const base = v;
        const put = (k3: Float32Array, o3: number, k2: Float32Array, o2: number, rim: number) => {
            const o = v * HEX_STRIDE;
            data[o] = centre3[cell * 3]; data[o + 1] = centre3[cell * 3 + 1]; data[o + 2] = centre3[cell * 3 + 2];
            data[o + 3] = centre2[cell * 2]; data[o + 4] = centre2[cell * 2 + 1];
            data[o + 5] = k3[o3]; data[o + 6] = k3[o3 + 1]; data[o + 7] = k3[o3 + 2];
            data[o + 8] = k2[o2]; data[o + 9] = k2[o2 + 1];
            data[o + 10] = cell; data[o + 11] = rim; data[o + 12] = hide[cell];
            v++;
        };
        put(centre3, cell * 3, centre2, cell * 2, 0);
        const first = cornerStart[cell];
        const n = cornerStart[cell + 1] - first;
        for (let k = 0; k < n; k++) put(corner3, (first + k) * 3, corner2, (first + k) * 2, 1);
        for (let k = 0; k < n; k++) {
            indices[i++] = base;
            indices[i++] = base + 1 + k;
            indices[i++] = base + 1 + ((k + 1) % n);
        }
    }
    return { data, indices };
}

/**
 * Each border segment as a quad, widened in screen space by the shader so the
 * stroke keeps its pixel width at any zoom (WebGL's own lines are 1px).
 */
function borderGeometry(patch: HexPatchData): { data: Float32Array; indices: Uint32Array } {
    const n = patch.borderCount;
    const data = new Float32Array(n * 4 * BORDER_STRIDE);
    const indices = new Uint32Array(n * 6);
    const { border3, border2, borderHide, borderCountries } = patch;
    let v = 0;
    let i = 0;
    for (let seg = 0; seg < n; seg++) {
        const base = v;
        for (const end of [0, 1]) {
            for (const side of [-1, 1]) {
                const o = v * BORDER_STRIDE;
                for (let j = 0; j < 6; j++) data[o + j] = border3[seg * 6 + j];
                for (let j = 0; j < 4; j++) data[o + 6 + j] = border2[seg * 4 + j];
                data[o + 10] = end; data[o + 11] = side; data[o + 12] = borderHide[seg];
                data[o + 13] = borderCountries[seg * 2]; data[o + 14] = borderCountries[seg * 2 + 1];
                v++;
            }
        }
        indices[i++] = base; indices[i++] = base + 1; indices[i++] = base + 2;
        indices[i++] = base + 1; indices[i++] = base + 3; indices[i++] = base + 2;
    }
    return { data, indices };
}

/** A patch as the GPU holds it. */
interface GpuPatch {
    resolution: ShownRes;
    globeBounds?: HexPatchData['globeBounds'];
    hex: Mesh;
    border: Mesh;
    texture: WebGLTexture;
    rows: number;
    pixels: Uint8Array;
}

/** Every surface samples the exact colour of the nearest geographic pixel. */
function createSurfaceTexture(gl: WebGL2RenderingContext): WebGLTexture {
    const texture = gl.createTexture();
    if (!texture) throw new Error('Could not allocate the map surface');
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
}

/**
 * A renderer on `canvas`, or null where WebGL2 is not available; the globe
 * then draws with canvas 2D. `onLost` fires if the GPU takes the context away
 * mid-session, which is the globe's cue to fall back the same way.
 */
export function createHexGlRenderer(
    canvas: HTMLCanvasElement,
    styleCount: number,
    onLost: () => void,
    projection?: Pick<MapProjection, 'project' | 'minLat' | 'maxLat'>,
): HexGlRenderer | null {
    const gl = canvas.getContext('webgl2', {
        alpha: true,
        premultipliedAlpha: true,
        antialias: true,
        depth: false,
        stencil: false,
        powerPreference: 'low-power',
    });
    if (!gl || gl.isContextLost()) return null;

    const hexProgram = link(gl, hexVertex(styleCount), HEX_FRAGMENT, HEX_LAYOUT, [
        'u_style', 'u_colors', 'u_scales', 'u_base', 'u_land', 'u_surface', 'u_surfaceEast', 'u_surfaceWest', 'u_tileAtlas', 'u_tileBounds', 'u_streetMode', 'u_styleMode', 'u_detailTiles', 'u_surfaceRows', 'u_surfaceZoom', 'u_morph', 'u_dpr',
    ]);
    const borderProgram = link(gl, BORDER_VERTEX, BORDER_FRAGMENT, BORDER_LAYOUT, [
        'u_halfWidths', 'u_neutral', 'u_accent', 'u_visitedCountries',
    ]);
    const oceanProgram = link(gl, OCEAN_VERTEX, OCEAN_FRAGMENT, OCEAN_LAYOUT, [
        'u_tileAtlas', 'u_tileBounds',
    ]);
    const oceanMesh = projection ? (() => {
        const { vertices, indices } = buildOceanMeshData(projection);
        return mesh(gl, vertices, indices, OCEAN_LAYOUT);
    })() : null;
    const countryLookup = gl.createTexture();
    if (!countryLookup) throw new Error('Could not allocate country lookup');
    const countryPixels = new Uint8Array(countryStyleIndex('ZZ') + 1);
    gl.bindTexture(gl.TEXTURE_2D, countryLookup);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, countryPixels.length, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    let lastVisited: ReadonlySet<string> | undefined;
    const patches = new Map<string, GpuPatch>();
    // One entry per asset URL even when the query cache reloads an expired look.
    const surfaces = new Map<string, { image: HTMLImageElement; texture: WebGLTexture }>();
    const bindSurface = (unit: number, image: HTMLImageElement) => {
        gl.activeTexture(unit);
        let cached = surfaces.get(image.src);
        if (cached?.image !== image) {
            const texture = createSurfaceTexture(gl);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
            if (cached) gl.deleteTexture(cached.texture);
            cached = { image, texture };
            surfaces.set(image.src, cached);
        }
        gl.bindTexture(gl.TEXTURE_2D, cached.texture);
    };

    const fineSurfaces = new Map<string, { texture: WebGLTexture; nextRow: number }>();
    const bandRows = 128;
    let bandCanvas: CanvasRenderingContext2D | null = null;
    const readBand = (image: FineSurfaceImage, row: number, rows: number) => {
        if ('pixels' in image) {
            const stride = image.width * 4;
            return image.pixels.subarray(row * stride, (row + rows) * stride);
        }
        if (!bandCanvas) {
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = bandRows;
            bandCanvas = canvas.getContext('2d', { willReadFrequently: true });
            if (!bandCanvas) throw new Error('Could not read map surface');
        }
        bandCanvas.drawImage(image, 0, row, image.width, rows, 0, 0, image.width, rows);
        return bandCanvas.getImageData(0, 0, image.width, rows).data;
    };
    // Leave the overview visible until both textures are complete.
    const bindFineSurfaces = (images: readonly [FineSurfaceImage, FineSurfaceImage]) => {
        let copiedBand = false;
        let ready = true;
        for (const [index, image] of images.entries()) {
            gl.activeTexture(gl.TEXTURE3 + index);
            let cached = fineSurfaces.get(image.src);
            if (copiedBand && (!cached || cached.nextRow < image.height)) {
                ready = false;
                continue;
            }
            if (!cached) {
                cached = { texture: createSurfaceTexture(gl), nextRow: 0 };
                gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, image.width, image.height);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                fineSurfaces.set(image.src, cached);
            }
            gl.bindTexture(gl.TEXTURE_2D, cached.texture);
            if (cached.nextRow === image.height) continue;
            const rows = Math.min(bandRows, image.height - cached.nextRow);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, cached.nextRow, image.width, rows, gl.RGBA, gl.UNSIGNED_BYTE, readBand(image, cached.nextRow, rows));
            cached.nextRow += rows;
            copiedBand = true;
            if (cached.nextRow < image.height) ready = false;
        }
        return ready;
    };

    let tileAtlasTex: WebGLTexture | null = null;
    let tileAtlasVersion = -1;
    const bindTileAtlas = (atlas: NonNullable<NonNullable<HexGlPalette['surface']>['tileAtlas']>) => {
        gl.activeTexture(gl.TEXTURE5);
        if (!tileAtlasTex) {
            tileAtlasTex = gl.createTexture();
            if (!tileAtlasTex) throw new Error('Could not allocate tile atlas texture');
            gl.bindTexture(gl.TEXTURE_2D, tileAtlasTex);
            gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, atlas.canvas.width, atlas.canvas.height);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        } else {
            gl.bindTexture(gl.TEXTURE_2D, tileAtlasTex);
        }
        if (tileAtlasVersion !== atlas.version) {
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
            tileAtlasVersion = atlas.version;
        }
    };

    let lost = false;
    const handleLost = () => {
        lost = true;
        onLost();
    };
    canvas.addEventListener('webglcontextlost', handleLost);

    const setShared = (program: Program, view: GlobeView) => {
        const u = program.uniforms;
        gl.uniform2f(u.get('u_view') ?? null, view.width, view.height);
        gl.uniform1f(u.get('u_radius') ?? null, view.radius);
        gl.uniform4f(u.get('u_turn') ?? null, view.cosRot, view.sinRot, view.cosLat, view.sinLat);
        gl.uniform4f(u.get('u_flat') ?? null, view.flatW, view.flatH, view.flatX, view.flatY);
        gl.uniform1f(u.get('u_progress') ?? null, view.progress);
    };

    const release = (patch: GpuPatch) => {
        for (const m of [patch.hex, patch.border]) {
            gl.deleteVertexArray(m.vao);
            for (const b of m.buffers) gl.deleteBuffer(b);
        }
        gl.deleteTexture(patch.texture);
    };

    const uploadStyles = (patch: GpuPatch) => {
        gl.bindTexture(gl.TEXTURE_2D, patch.texture);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, STYLE_TEX_WIDTH, patch.rows, gl.RED, gl.UNSIGNED_BYTE, patch.pixels);
    };

    return {
        addPatch(key, data, resolution = 3) {
            if (lost) return;
            const old = patches.get(key);
            if (old) release(old);
            const hexGeo = hexGeometry(data);
            const borderGeo = borderGeometry(data);
            const rows = Math.max(1, Math.ceil(data.count / STYLE_TEX_WIDTH));
            const pixels = new Uint8Array(STYLE_TEX_WIDTH * rows);
            const texture = gl.createTexture();
            if (!texture) throw new Error('createTexture failed');
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, STYLE_TEX_WIDTH, rows, 0, gl.RED, gl.UNSIGNED_BYTE, pixels);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            patches.set(key, {
                resolution,
                globeBounds: data.globeBounds,
                hex: mesh(gl, hexGeo.data, hexGeo.indices, HEX_LAYOUT),
                border: mesh(gl, borderGeo.data, borderGeo.indices, BORDER_LAYOUT),
                texture,
                rows,
                pixels,
            });
        },

        hasPatch(key) {
            return patches.has(key);
        },

        removePatch(key) {
            const patch = patches.get(key);
            if (!patch) return;
            if (!lost) release(patch);
            patches.delete(key);
        },

        setPatchStyles(key, styles) {
            const patch = patches.get(key);
            if (lost || !patch) return;
            patch.pixels.set(styles.subarray(0, Math.min(styles.length, patch.pixels.length)));
            uploadStyles(patch);
        },

        render(view, palette, borders, draws) {
            if (lost) return false;
            // Resizing reallocates the drawing buffer, so only on a change.
            const width = Math.max(1, Math.round(view.width * view.dpr));
            const height = Math.max(1, Math.round(view.height * view.dpr));
            if (canvas.width !== width) canvas.width = width;
            if (canvas.height !== height) canvas.height = height;
            gl.viewport(0, 0, width, height);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            if (view.width <= 0 || view.height <= 0) return false;
            gl.enable(gl.BLEND);
            const visible = draws.filter(draw => {
                const patch = patches.get(draw.key);
                if (!patch || draw.alpha <= 0.004) return false;
                if (view.progress !== 1 || !patch.globeBounds) return true;
                const { center, radius } = patch.globeBounds;
                const p = projectToGlobe(view, center);
                // Include the slight expansion of the land pass and the widest border join.
                const pad = radius * view.radius * 1.12 + 4;
                return p.z >= -radius && p.x >= -pad && p.x <= view.width + pad && p.y >= -pad && p.y <= view.height + pad;
            });

            if (borders.alpha > 0.015) {
                gl.useProgram(borderProgram.program);
                setShared(borderProgram, view);
                // A quad under a device pixel wide is left to multisampling,
                // which a browser may not give. Draw it a pixel wide instead,
                // and fainter by as much, so it covers what it would have.
                const minHalf = 0.5 / view.dpr;
                const halfWidth = Math.max(borders.halfWidth, minHalf);
                const u = borderProgram.uniforms;
                gl.uniform2f(u.get('u_halfWidths') ?? null, halfWidth, Math.max(0.75, borders.halfWidth + 0.4));
                const neutralAlpha = borders.alpha * borders.halfWidth / halfWidth;
                gl.uniform4f(u.get('u_neutral') ?? null, borders.shade, borders.shade, borders.shade, neutralAlpha);
                gl.uniform4f(u.get('u_accent') ?? null, ...borders.accent, Math.min(1, borders.alpha * 3));
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, countryLookup);
                gl.uniform1i(u.get('u_visitedCountries') ?? null, 0);
                if (lastVisited !== borders.visited) {
                    countryPixels.fill(0);
                    for (const code of borders.visited) {
                        const index = countryStyleIndex(code);
                        if (index > 0) countryPixels[index] = 255;
                    }
                    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
                    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, countryPixels.length, 1, gl.RED, gl.UNSIGNED_BYTE, countryPixels);
                    lastVisited = borders.visited;
                }
                // Segments meet at every hex corner, and their quads overlap
                // there; so do the two halves of a border between patches.
                // MAX rather than blending keeps those joints the same
                // strength as the line, as one canvas stroke would be.
                gl.blendEquation(gl.MAX);
                for (const draw of visible) {
                    const bAlpha = draw.backdropAlpha ?? draw.alpha;
                    if (bAlpha <= 0.004) continue;
                    gl.uniform1f(u.get('u_alpha') ?? null, bAlpha);
                    const patch = patches.get(draw.key)!;
                    gl.bindVertexArray(patch.border.vao);
                    gl.drawElements(gl.TRIANGLES, patch.border.count, gl.UNSIGNED_INT, 0);
                }
            }

            gl.useProgram(hexProgram.program);
            setShared(hexProgram, view);
            gl.uniform4fv(hexProgram.uniforms.get('u_colors') ?? null, palette.colors);
            gl.uniform1fv(hexProgram.uniforms.get('u_scales') ?? null, palette.scales);
            const surface = palette.surface;
            gl.uniform1f(hexProgram.uniforms.get('u_surfaceZoom') ?? null, surface?.zoom ?? 0);
            gl.uniform1i(hexProgram.uniforms.get('u_styleMode') ?? null, surface?.styleMode ?? 0);
            gl.uniform1f(hexProgram.uniforms.get('u_morph') ?? null, 1);
            gl.uniform1f(hexProgram.uniforms.get('u_dpr') ?? null, view.dpr);
            gl.uniform1i(hexProgram.uniforms.get('u_surface') ?? null, surface ? 1 : 0);
            const fineImages = surface?.fineImages;
            const fineReady = fineImages ? bindFineSurfaces(fineImages) : false;
            gl.uniform1i(hexProgram.uniforms.get('u_surfaceWest') ?? null, fineReady ? 3 : 0);
            gl.uniform1i(hexProgram.uniforms.get('u_surfaceEast') ?? null, fineReady ? 4 : 0);
            const tileAtlas = surface?.tileAtlas;
            if (tileAtlas && tileAtlas.bounds[3] > 0) {
                bindTileAtlas(tileAtlas);
                gl.uniform1i(hexProgram.uniforms.get('u_tileAtlas') ?? null, 5);
                gl.uniform4f(
                    hexProgram.uniforms.get('u_tileBounds') ?? null,
                    tileAtlas.bounds[0],
                    tileAtlas.bounds[1],
                    tileAtlas.bounds[2],
                    tileAtlas.bounds[3],
                );
                gl.uniform1f(hexProgram.uniforms.get('u_streetMode') ?? null, tileAtlas.streetMode ? 1 : 0);
            } else {
                gl.uniform1i(hexProgram.uniforms.get('u_tileAtlas') ?? null, 0);
                gl.uniform4f(hexProgram.uniforms.get('u_tileBounds') ?? null, 0, 0, 0, 0);
                gl.uniform1f(hexProgram.uniforms.get('u_streetMode') ?? null, 0);
            }
            if (surface) bindSurface(gl.TEXTURE1, surface.image);
            gl.activeTexture(gl.TEXTURE0);
            gl.uniform1i(hexProgram.uniforms.get('u_style') ?? null, 0);
            gl.blendEquation(gl.FUNC_ADD);

            if (palette.land && !surface) {
                // Under what is already drawn (the borders), not over it:
                // "destination over", so a border keeps its strength on land.
                gl.uniform1f(hexProgram.uniforms.get('u_base') ?? null, 1);
                gl.uniform4fv(hexProgram.uniforms.get('u_land') ?? null, palette.land);
                gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE);
                for (const draw of visible) {
                    const bAlpha = draw.backdropAlpha ?? draw.alpha;
                    if (bAlpha <= 0.004) continue;
                    const patch = patches.get(draw.key)!;
                    gl.uniform1f(hexProgram.uniforms.get('u_alpha') ?? null, bAlpha);
                    gl.bindTexture(gl.TEXTURE_2D, patch.texture);
                    gl.bindVertexArray(patch.hex.vao);
                    gl.drawElements(gl.TRIANGLES, patch.hex.count, gl.UNSIGNED_INT, 0);
                }
                gl.uniform1f(hexProgram.uniforms.get('u_base') ?? null, 0);
            }

            // Geographic cells cover their whole footprint. Composite them behind
            // the borders so a fine country boundary stays visible at every zoom.
            // During a resolution cross-fade, destination-over draws the incoming
            // level (`backdropAlpha === 1`) first at `draw.alpha` and the outgoing
            // level (`backdropAlpha === 0`) second at `1.0`, blending the two
            // without letting ocean bleed through.
            if (surface) gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE);
            else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            const cellDraws = surface && visible.some((d) => d.backdropAlpha === 0)
                ? [...visible.filter((d) => d.backdropAlpha !== 0), ...visible.filter((d) => d.backdropAlpha === 0)]
                : visible;
            for (const draw of cellDraws) {
                const cAlpha = surface && draw.backdropAlpha === 0 ? 1 : draw.alpha;
                if (cAlpha <= 0.004) continue;
                const patch = patches.get(draw.key)!;
                if (surface) {
                    gl.uniform1i(hexProgram.uniforms.get('u_detailTiles') ?? null, patch.resolution >= 6 ? 1 : 0);
                    // Patches at level 6+ use native 5400x2700 hemisphere images when loaded, falling back to overview colours.
                    const slice = patch.resolution >= 6
                        ? (fineReady ? null : surfaceRows[5])
                        : surfaceRows[patch.resolution as 3 | 4 | 5];
                    gl.uniform2f(hexProgram.uniforms.get('u_surfaceRows') ?? null, slice?.first ?? 0, slice?.rows ?? 0);
                }
                gl.uniform1f(hexProgram.uniforms.get('u_morph') ?? null, draw.morph ?? 1);
                gl.uniform1f(hexProgram.uniforms.get('u_alpha') ?? null, cAlpha);
                gl.bindTexture(gl.TEXTURE_2D, patch.texture);
                gl.bindVertexArray(patch.hex.vao);
                gl.drawElements(gl.TRIANGLES, patch.hex.count, gl.UNSIGNED_INT, 0);
            }
            // Seabed pass for Ocean floor mode (styleMode === 10): drawn behind land hexes
            // and borders with destination-over so bathymetry fills only ocean pixels.
            if (oceanMesh && surface?.styleMode === 10 && tileAtlas && tileAtlas.bounds[3] > 0) {
                gl.useProgram(oceanProgram.program);
                setShared(oceanProgram, view);
                gl.uniform1i(oceanProgram.uniforms.get('u_tileAtlas') ?? null, 5);
                gl.uniform4f(
                    oceanProgram.uniforms.get('u_tileBounds') ?? null,
                    tileAtlas.bounds[0],
                    tileAtlas.bounds[1],
                    tileAtlas.bounds[2],
                    tileAtlas.bounds[3],
                );
                gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE);
                gl.bindVertexArray(oceanMesh.vao);
                gl.drawElements(gl.TRIANGLES, oceanMesh.count, gl.UNSIGNED_INT, 0);
            }
            gl.bindVertexArray(null);
            return !!fineImages && !fineReady;
        },

        dispose() {
            canvas.removeEventListener('webglcontextlost', handleLost);
            if (!lost) {
                for (const patch of patches.values()) release(patch);
                for (const cached of surfaces.values()) gl.deleteTexture(cached.texture);
                for (const cached of fineSurfaces.values()) gl.deleteTexture(cached.texture);
                if (tileAtlasTex) gl.deleteTexture(tileAtlasTex);
                gl.deleteTexture(countryLookup);
                if (oceanMesh) {
                    gl.deleteVertexArray(oceanMesh.vao);
                    oceanMesh.buffers.forEach((b) => gl.deleteBuffer(b));
                }
                gl.deleteProgram(hexProgram.program);
                gl.deleteProgram(borderProgram.program);
                gl.deleteProgram(oceanProgram.program);
            }
            patches.clear();
            surfaces.clear();
            fineSurfaces.clear();
            bandCanvas = null;
            // Give the context back once the canvas has left the page, rather
            // than waiting on garbage collection: browsers cap live contexts.
            // A canvas still attached is being re-mounted (Fast Refresh, or a
            // new tier), and losing its context would leave the next renderer
            // on it nothing to draw with.
            setTimeout(() => {
                if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext();
            }, 0);
        },
    };
}
