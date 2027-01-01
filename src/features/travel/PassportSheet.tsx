import { memo } from 'react';
import { vehicleMarker } from '@/features/travel/globe/vehicleMarker';
import type { TravelItinerary } from './journal-types';
import { PAGE, type PassportPage, type Sticker } from './passport-model';

const HAND = '"Bradley Hand", "Noteworthy", "Segoe Print", "Comic Sans MS", cursive';
const INK = 'hsl(var(--foreground))';
const PAPER = 'hsl(var(--card))';

const WAVES = Array.from({ length: Math.ceil(PAGE.height / 18) }, (_, i) => `M-10 ${i * 18 + 6}q15 -9 30 0t30 0${'t30 0'.repeat(11)}`).join('');

/** Line drawings in the page's units, standing on its foot: a bridge, a clock tower, a pagoda, a dome and two pyramids. */
const LANDMARKS = [
  'M0 470H360M0 480H360M100 500V330H112V500M248 500V330H260V500M0 455Q60 430 106 335Q180 480 254 335Q300 430 360 455M130 380V470M150 408V470M170 424V470M190 424V470M210 408V470M230 380V470M76 390V470M50 424V470M284 390V470M310 424V470',
  'M150 510V260H210V510M144 260H216V205H144ZM150 205L180 130L210 205M180 232m-20 0a20 20 0 1 0 40 0a20 20 0 1 0 -40 0M180 232V218M180 232H190M162 280V500M174 280V500M186 280V500M198 280V500M0 510H360M40 510V430H150M210 430H320V510M60 450V490M80 450V490M100 450V490M120 450V490M240 450V490M260 450V490M280 450V490M300 450V490',
  'M90 510H270M110 510V460H250V510M70 460Q100 455 120 430H240Q260 455 290 460ZM125 430V392H235V430M88 392Q115 386 132 364H228Q245 386 272 392ZM138 364V330H222V364M104 330Q128 324 144 304H216Q232 324 256 330ZM152 304V276H208V304M122 276Q160 266 180 226Q200 266 238 276ZM180 226V186M165 510V476H195V510',
  'M70 510V400H290V510M50 510H310M60 400H300M120 400V360H240V400M120 360C110 300 150 270 180 262C210 270 250 300 240 360M180 262V226M172 236H188M90 510V430Q105 412 120 430V510M240 510V430Q255 412 270 430V510M155 510V440Q180 408 205 440V510M40 510V310L48 290L56 310V510M304 510V310L312 290L320 310V510',
  'M-10 510H370M10 510L130 300L250 510M130 300L160 510M170 510L270 360L350 510M270 360L288 510M300 230m-24 0a24 24 0 1 0 48 0a24 24 0 1 0 -48 0',
];

/** Type that fits `width`: every letter of the site's face is three fifths of its size wide. */
const fit = (lines: string[], width: number, most: number) =>
  Math.min(lines.length > 1 ? most * 0.5 : most, width / (Math.max(...lines.map(line => line.length)) * 0.62));

/** The name of the place, its lines centred on `y`. */
function Place({ lines, y, size, ...more }: { lines: string[]; y: number; size: number } & Omit<React.SVGProps<SVGTextElement>, 'y'>) {
  const top = y + size * 0.36 - ((lines.length - 1) * size) / 2;
  return <text textAnchor="middle" fontSize={size} {...more}>{lines.map((line, i) => <tspan key={i} x="0" y={top + i * size}>{line}</tspan>)}</text>;
}

function Round({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  return <g transform={`translate(${x} ${y})`}><circle r="13" fill={PAPER} stroke={INK} strokeWidth="1.5" />{children}</g>;
}

/** The airline or the vehicle, and the country it arrived in. */
function Badges({ sticker, x, y }: { sticker: Sticker; x: number; y: number }) {
  const { airline, country, kind, item } = sticker;
  return <>
    <Round x={x} y={y}>
      {airline
        ? <text textAnchor="middle" y="4" fontSize={airline.length > 2 ? 9 : 11} fontWeight="700" fill={INK}>{airline}</text>
        : <path d={vehicleMarker(kind, item.vehicle_type).path} transform="scale(.75) translate(-12 -12)" fill={INK} />}
    </Round>
    {country && <Round x={x + 22} y={y}>
      {/* The letters show until the flag is here, or if it never comes. */}
      <text textAnchor="middle" y="4" fontSize="11" fontWeight="700" fill={INK}>{country}</text>
      <image href={`https://flagcdn.com/w80/${country.toLowerCase()}.png`} x="-18" y="-12" width="36" height="24" preserveAspectRatio="xMidYMid slice" clipPath="url(#passport-round)"
        onError={event => { event.currentTarget.style.display = 'none'; }} />
    </Round>}
  </>;
}

const SIZES = { block: [150, 100], oval: [160, 116], badge: [150, 104], cut: [156, 92] } as const;

function StickerFace({ sticker, id }: { sticker: Sticker; id: string }) {
  const { shape, place, date, service, kind } = sticker;
  const tone = `hsl(var(--${sticker.tone}))`;
  const [w, h] = SIZES[shape];
  const middle = { textAnchor: 'middle' as const };

  if (shape === 'block') return <>
    <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="10" fill={tone} stroke={PAPER} strokeWidth="4" />
    <Place lines={place} y={-16} size={fit(place, w - 16, 58)} fontWeight="700" fill={PAPER} />
    <text x={-w / 2 + 10} y={h / 2 - 24} fontSize="12" fontWeight="700" fill={PAPER}>{service}</text>
    <text x={-w / 2 + 10} y={h / 2 - 10} fontSize="12" fill={PAPER}>{date}</text>
    <Badges sticker={sticker} x={w / 2 - 40} y={h / 2 - 18} />
  </>;

  if (shape === 'oval') return <>
    <ellipse rx={w / 2} ry={h / 2} fill={PAPER} />
    <ellipse rx={w / 2 - 3} ry={h / 2 - 3} fill="none" stroke={tone} strokeWidth="3" />
    <ellipse rx={w / 2 - 22} ry={h / 2 - 22} fill="none" stroke={tone} strokeWidth="1" />
    <path id={`${id}-top`} d={`M${-w / 2 + 16} 0A${w / 2 - 16} ${h / 2 - 16} 0 0 1 ${w / 2 - 16} 0`} fill="none" />
    <path id={`${id}-foot`} d={`M${-w / 2 + 8} 0A${w / 2 - 8} ${h / 2 - 8} 0 0 0 ${w / 2 - 8} 0`} fill="none" />
    <text {...middle} fontSize="12" fontWeight="700" fill={tone}><textPath href={`#${id}-top`} startOffset="50%">{service ?? `By ${kind === 'drive' ? 'car' : kind}`}</textPath></text>
    <text {...middle} fontSize="12" fontWeight="700" fill={tone}><textPath href={`#${id}-foot`} startOffset="50%">{date}</textPath></text>
    <Place lines={place} y={-11} size={fit(place, w - 52, 40)} fontWeight="700" fill={tone} />
    <g transform="translate(0 18) scale(.8)"><Badges sticker={sticker} x={sticker.country ? -11 : 0} y={0} /></g>
  </>;

  if (shape === 'badge') return <>
    <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="12" fill={tone} stroke={PAPER} strokeWidth="4" />
    <text {...middle} y={-h / 2 + 18} fontSize="14" fontWeight="700" letterSpacing="2" fill={PAPER}>HELLO</text>
    <text {...middle} y={-h / 2 + 32} fontSize="12" fill={PAPER}>I took this {kind}</text>
    <rect x={-w / 2 + 4} y={-h / 2 + 38} width={w - 8} height={h - 52} fill={PAPER} />
    <Place lines={place} y={-h / 2 + 54} size={fit(place, w - 24, 28)} fill={INK} style={{ fontFamily: HAND }} />
    <text {...middle} y={-h / 2 + 80} fontSize="12" fill={INK} style={{ fontFamily: HAND }}>{[service, date].filter(Boolean).join(', ')}</text>
    <Badges sticker={sticker} x={w / 2 - 28} y={h / 2 - 4} />
  </>;

  const big = fit(place, w, 62);
  const foot = big * (place.length > 1 ? 1 : 0.36) + 6;
  const cut = { ...middle, fontWeight: 700, stroke: PAPER, strokeLinejoin: 'round' as const, paintOrder: 'stroke' };
  return <>
    <g fill={tone} {...cut}>
      <Place lines={place} y={-14} size={big} strokeWidth="12" />
      <text y={foot} strokeWidth="9" fontSize="13">{[service, date].filter(Boolean).join(' · ')}</text>
    </g>
    <Badges sticker={sticker} x={sticker.country ? -11 : 0} y={foot + 20} />
  </>;
}

/** One page, whole, as a drawing: the same one is on the screen and in a shared picture. */
export const PassportSheet = memo(function PassportSheet({ page, number, onOpen }: {
  page: PassportPage; number: number; onOpen?: (item: TravelItinerary) => void;
}) {
  return (
    <svg viewBox={`0 0 ${PAGE.width} ${PAGE.height}`} role="group" aria-label={`Page ${number}${page.year ? `, ${page.year}` : ''}`} style={{ fontFamily: 'var(--font-body)' }}>
      <clipPath id="passport-round"><circle r="12" /></clipPath>
      <g fill="none" stroke={INK} aria-hidden="true">
        <path d={WAVES} strokeOpacity=".07" />
        <path d={LANDMARKS[number % LANDMARKS.length]} strokeOpacity=".16" strokeWidth="1.5" strokeLinejoin="round" />
      </g>
      <text x={PAGE.width / 2} y="36" textAnchor="middle" fontSize="20" fontWeight="700" fill={INK} aria-hidden="true">{page.year}</text>
      <text x={PAGE.width / 2} y={PAGE.height - 14} textAnchor="middle" fontSize="12" fill={INK} aria-hidden="true">{number}</text>
      {page.stickers.map(sticker => {
        const { item, x, y, tilt, shape } = sticker;
        const [w, h] = SIZES[shape];
        const open = () => onOpen?.(item);
        return (
          <g key={item.id} className="passport-sticker" transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${tilt.toFixed(1)})`}
            data-journey={item.id} role="button" tabIndex={0} aria-label={[item.title, sticker.from && `from ${sticker.from}`, sticker.date].filter(Boolean).join(', ')}
            onClick={open} onKeyDown={event => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              open();
            }}>
            <StickerFace sticker={sticker} id={`sticker-${item.id}`} />
            <rect className="passport-ring" x={-w / 2 - 5} y={-h / 2 - 5} width={w + 10} height={h + 10} rx="12" fill="none" stroke="hsl(var(--ring))" strokeWidth="3" />
          </g>
        );
      })}
    </svg>
  );
});
