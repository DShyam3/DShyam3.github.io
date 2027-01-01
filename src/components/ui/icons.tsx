/**
 * The site's one icon set: Pixelarticons (MIT), drawn on a 24px pixel grid so
 * an icon reads as part of the Doto lettering beside it.
 *
 * Exports keep the names the app already used, so picking an icon is
 * `import { Search } from '@/components/ui/icons'`. Do not import another icon
 * package; ESLint refuses it. Icons are single-colour and inherit the text
 * colour around them.
 */
import * as React from 'react';
import {
  AArrowUp as PxAArrowUp,
  AlarmClock as PxAlarmClock,
  Archive as PxArchive,
  ArrowBarLeft as PxArrowBarLeft,
  ArrowBarRight as PxArrowBarRight,
  ArrowDown as PxArrowDown,
  ArrowLeft as PxArrowLeft,
  ArrowRight as PxArrowRight,
  ArrowUp as PxArrowUp,
  ArrowsHorizontal as PxArrowsHorizontal,
  Attachment as PxAttachment,
  AudioWaveform as PxAudioWaveform,
  Backpack as PxBackpack,
  Banknote as PxBanknote,
  Barcode as PxBarcode,
  Bell as PxBell,
  BookOpen as PxBookOpen,
  Box as PxBox,
  Briefcase as PxBriefcase,
  Bulletlist as PxBulletlist,
  Bus as PxBus,
  Calendar as PxCalendar,
  CalendarRange as PxCalendarRange,
  CalendarWeeks as PxCalendarWeeks,
  Camera as PxCamera,
  Cancel as PxCancel,
  Car as PxCar,
  Chart as PxChart,
  ChartLine as PxChartLine,
  Check as PxCheck,
  CheckboxOn as PxCheckboxOn,
  ChevronDown as PxChevronDown,
  ChevronLeft as PxChevronLeft,
  ChevronRight as PxChevronRight,
  ChevronUp as PxChevronUp,
  ChevronsVertical as PxChevronsVertical,
  Circle as PxCircle,
  CircleInfo as PxCircleInfo,
  CircleQuestion as PxCircleQuestion,
  Clapperboard as PxClapperboard,
  ClipboardNote as PxClipboardNote,
  Clock as PxClock,
  Close as PxClose,
  Coins as PxCoins,
  Collapse as PxCollapse,
  Compass as PxCompass,
  Copy as PxCopy,
  Cpu as PxCpu,
  CreditCard as PxCreditCard,
  DateTime as PxDateTime,
  DiamondGem as PxDiamondGem,
  Directions as PxDirections,
  Dollar as PxDollar,
  Download as PxDownload,
  Expand as PxExpand,
  ExternalLink as PxExternalLink,
  Eye as PxEye,
  EyeOff as PxEyeOff,
  Feather as PxFeather,
  File as PxFile,
  FileText as PxFileText,
  Files as PxFiles,
  Filter as PxFilter,
  Fire as PxFire,
  Flag as PxFlag,
  Folder as PxFolder,
  GitBranch as PxGitBranch,
  Globe as PxGlobe,
  Gps as PxGps,
  Gps2 as PxGps2,
  Grid2x22 as PxGrid2x22,
  Home as PxHome,
  HotelBed as PxHotelBed,
  Hourglass as PxHourglass,
  Image as PxImage,
  Label as PxLabel,
  Layout as PxLayout,
  Library as PxLibrary,
  Link as PxLink,
  ListBox as PxListBox,
  Loader as PxLoader,
  Lock as PxLock,
  Map as PxMap,
  MapPin as PxMapPin,
  Minus as PxMinus,
  Monitor as PxMonitor,
  Moon as PxMoon,
  MoreHorizontal as PxMoreHorizontal,
  Mug as PxMug,
  Notebook as PxNotebook,
  Pause as PxPause,
  PenSquare as PxPenSquare,
  Pencil as PxPencil,
  Percent as PxPercent,
  Plus as PxPlus,
  QuoteTextInline as PxQuoteTextInline,
  Radio as PxRadio,
  Receipt as PxReceipt,
  Redo as PxRedo,
  Refresh as PxRefresh,
  Reload as PxReload,
  Repeat as PxRepeat,
  Rss as PxRss,
  Save as PxSave,
  Script as PxScript,
  Search as PxSearch,
  Share as PxShare,
  Shield as PxShield,
  Ship as PxShip,
  SlidersHorizontal as PxSlidersHorizontal,
  SpeedMedium as PxSpeedMedium,
  Square as PxSquare,
  SquareAlert as PxSquareAlert,
  Subscriptions as PxSubscriptions,
  Suitcase as PxSuitcase,
  Sun as PxSun,
  Sunglasses as PxSunglasses,
  Target as PxTarget,
  Teach as PxTeach,
  Terminal as PxTerminal,
  ToolCase as PxToolCase,
  Trash as PxTrash,
  TrendingUp as PxTrendingUp,
  Trophy as PxTrophy,
  Tv as PxTv,
  University as PxUniversity,
  Unlock as PxUnlock,
  Upload as PxUpload,
  User as PxUser,
  Users as PxUsers,
  Wallet as PxWallet,
  WarningDiamond as PxWarningDiamond,
  Smile as PxSmile,
} from 'pixelarticons/react';
import { cn } from '@/lib/utils';

export type IconProps = Omit<React.SVGProps<SVGSVGElement>, 'ref'> & {
  /** Pixels; a `h-*`/`w-*` class wins over it. */
  size?: number;
};
export type IconComponent = React.ForwardRefExoticComponent<
  IconProps & React.RefAttributes<SVGSVGElement>
>;

type Glyph = (props: React.SVGProps<SVGSVGElement>) => React.JSX.Element;

/** Decorative unless the caller names it. */
const hidden = (props: IconProps) =>
  props['aria-label'] || props['aria-labelledby'] ? undefined : true;

function icon(name: string, Source: Glyph): IconComponent {
  // Called rather than rendered: Pixelarticons' components do not forward refs.
  const Icon = React.forwardRef<SVGSVGElement, IconProps>(({ className, size = 24, ...props }, ref) =>
    Source({
      width: size,
      height: size,
      'aria-hidden': hidden(props),
      className: cn('shrink-0', className),
      ...props,
      ref,
    }),
  );
  Icon.displayName = name;
  return Icon;
}

/** An icon Pixelarticons lacks, or one with a filled state: `inside` is drawn
 *  when the caller adds a `fill-*` class, as a starred or favourite item does. */
function drawn(name: string, d: string, inside?: string): IconComponent {
  const Icon = React.forwardRef<SVGSVGElement, IconProps>(({ className, size = 24, ...props }, ref) => (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden={hidden(props)}
      className={cn('shrink-0', className)}
      {...props}
    >
      <path d={d} />
      {inside && /(^|\s)fill-(?!none)/.test(className ?? '') ? <path d={inside} /> : null}
    </svg>
  ));
  Icon.displayName = name;
  return Icon;
}

export const X = icon('X', PxClose);
export const Plus = icon('Plus', PxPlus);
export const Check = icon('Check', PxCheck);
export const Trash2 = icon('Trash2', PxTrash);
export const ChevronDown = icon('ChevronDown', PxChevronDown);
export const ChevronUp = icon('ChevronUp', PxChevronUp);
export const ChevronRight = icon('ChevronRight', PxChevronRight);
export const ChevronLeft = icon('ChevronLeft', PxChevronLeft);
export const ChevronsUpDown = icon('ChevronsUpDown', PxChevronsVertical);
export const Loader2 = icon('Loader2', PxLoader);
export const Search = icon('Search', PxSearch);
export const Tv = icon('Tv', PxTv);
export const Clock = icon('Clock', PxClock);
export const Upload = icon('Upload', PxUpload);
export const Download = icon('Download', PxDownload);
export const Film = icon('Film', PxClapperboard);
export const Clapperboard = icon('Clapperboard', PxClapperboard);
export const AlertTriangle = icon('AlertTriangle', PxWarningDiamond);
export const TriangleAlert = icon('TriangleAlert', PxWarningDiamond);
export const Pencil = icon('Pencil', PxPencil);
export const Edit2 = icon('Edit2', PxPencil);
export const PenLine = icon('PenLine', PxPenSquare);
export const Calendar = icon('Calendar', PxCalendar);
export const CalendarDays = icon('CalendarDays', PxCalendarWeeks);
export const CalendarClock = icon('CalendarClock', PxDateTime);
export const Eye = icon('Eye', PxEye);
export const EyeOff = icon('EyeOff', PxEyeOff);
export const RefreshCw = icon('RefreshCw', PxRefresh);
export const RefreshCcw = icon('RefreshCcw', PxRefresh);
export const RotateCcw = icon('RotateCcw', PxReload);
export const Repeat = icon('Repeat', PxRepeat);
export const RotateCw = icon('RotateCw', PxRedo);
export const BookOpen = icon('BookOpen', PxBookOpen);
export const ExternalLink = icon('ExternalLink', PxExternalLink);
export const MapPin = icon('MapPin', PxMapPin);
export const Package = icon('Package', PxBox);
export const Filter = icon('Filter', PxFilter);
export const Info = icon('Info', PxCircleInfo);
export const ArrowRight = icon('ArrowRight', PxArrowRight);
export const ArrowLeft = icon('ArrowLeft', PxArrowLeft);
export const ArrowUp = icon('ArrowUp', PxArrowUp);
export const ArrowDown = icon('ArrowDown', PxArrowDown);
export const History = icon('History', PxHourglass);
export const MoreHorizontal = icon('MoreHorizontal', PxMoreHorizontal);
export const FileUp = icon('FileUp', PxFile);
export const FileText = icon('FileText', PxFileText);
export const TrendingUp = icon('TrendingUp', PxTrendingUp);
export const User = icon('User', PxUser);
export const Users = icon('Users', PxUsers);
export const Landmark = icon('Landmark', PxUniversity);
export const Copy = icon('Copy', PxCopy);
export const Briefcase = icon('Briefcase', PxBriefcase);
export const Target = icon('Target', PxTarget);
export const DollarSign = icon('DollarSign', PxDollar);
export const GraduationCap = icon('GraduationCap', PxTeach);
export const ShieldCheck = icon('ShieldCheck', PxShield);
export const Timer = icon('Timer', PxAlarmClock);
export const Pause = icon('Pause', PxPause);
export const PauseCircle = icon('PauseCircle', PxPause);
export const Minus = icon('Minus', PxMinus);
export const Archive = icon('Archive', PxArchive);
export const Compass = icon('Compass', PxCompass);
export const Route = icon('Route', PxDirections);
export const Trophy = icon('Trophy', PxTrophy);
export const Layers = icon('Layers', PxFiles);
export const Map = icon('Map', PxMap);
export const Library = icon('Library', PxLibrary);
export const Circle = icon('Circle', PxCircle);
export const Save = icon('Save', PxSave);
export const Lock = icon('Lock', PxLock);
export const LockOpen = icon('LockOpen', PxUnlock);
export const FolderGit2 = icon('FolderGit2', PxGitBranch);
export const FolderOpen = icon('FolderOpen', PxFolder);
export const Image = icon('Image', PxImage);
export const Cpu = icon('Cpu', PxCpu);
export const SlidersHorizontal = icon('SlidersHorizontal', PxSlidersHorizontal);
export const Terminal = icon('Terminal', PxTerminal);
export const ArrowLeftRight = icon('ArrowLeftRight', PxArrowsHorizontal);
export const ArrowRightLeft = icon('ArrowRightLeft', PxArrowsHorizontal);
export const LayoutDashboard = icon('LayoutDashboard', PxLayout);
export const LineChart = icon('LineChart', PxChartLine);
export const ChartColumn = icon('ChartColumn', PxChart);
export const BarChart3 = icon('BarChart3', PxChart);
export const Receipt = icon('Receipt', PxReceipt);
export const CreditCard = icon('CreditCard', PxCreditCard);
export const Tag = icon('Tag', PxLabel);
export const CircleAlert = icon('CircleAlert', PxSquareAlert);
export const Coins = icon('Coins', PxCoins);
export const Link2 = icon('Link2', PxLink);
export const Paperclip = icon('Paperclip', PxAttachment);
export const Ban = icon('Ban', PxCancel);
export const CircleOff = icon('CircleOff', PxCancel);
export const Activity = icon('Activity', PxAudioWaveform);
export const PiggyBank = icon('PiggyBank', PxCoins);
export const Crosshair = icon('Crosshair', PxGps);
export const LocateFixed = icon('LocateFixed', PxGps2);
export const SkipBack = icon('SkipBack', PxArrowBarLeft);
export const SkipForward = icon('SkipForward', PxArrowBarRight);
export const Square = icon('Square', PxSquare);
export const Globe = icon('Globe', PxGlobe);
export const Flag = icon('Flag', PxFlag);
export const Maximize2 = icon('Maximize2', PxExpand);
export const Minimize2 = icon('Minimize2', PxCollapse);
export const BedDouble = icon('BedDouble', PxHotelBed);
export const Bus = icon('Bus', PxBus);
export const Car = icon('Car', PxCar);
export const Ship = icon('Ship', PxShip);
export const Ticket = icon('Ticket', PxBarcode);
export const Camera = icon('Camera', PxCamera);
export const Bell = icon('Bell', PxBell);
export const Flame = icon('Flame', PxFire);
export const ChefHat = icon('ChefHat', PxMug);
export const Quote = icon('Quote', PxQuoteTextInline);
export const List = icon('List', PxBulletlist);
export const ListVideo = icon('ListVideo', PxSubscriptions);
export const Backpack = icon('Backpack', PxBackpack);
export const Radio = icon('Radio', PxRadio);
export const Script = icon('Script', PxScript);
export const DiamondGem = icon('DiamondGem', PxDiamondGem);
export const Feather = icon('Feather', PxFeather);
export const Mug = icon('Mug', PxMug);
export const ToolCase = icon('ToolCase', PxToolCase);
export const Sun = icon('Sun', PxSun);
export const Smile = icon('Smile', PxSmile);
export const Moon = icon('Moon', PxMoon);
export const Monitor = icon('Monitor', PxMonitor);
export const Layout = icon('Layout', PxLayout);
export const LayoutGrid = icon('LayoutGrid', PxGrid2x22);
export const TextSize = icon('TextSize', PxAArrowUp);
export const Notebook = icon('Notebook', PxNotebook);
export const Home = icon('Home', PxHome);
export const Wallet = icon('Wallet', PxWallet);
export const Percent = icon('Percent', PxPercent);
export const Banknote = icon('Banknote', PxBanknote);
export const Table2 = icon('Table2', PxListBox);
export const ListChecks = icon('ListChecks', PxCheckboxOn);
export const BookmarkCheck = icon('BookmarkCheck', PxCheckboxOn);
export const CalendarRange = icon('CalendarRange', PxCalendarRange);
export const ClipboardList = icon('ClipboardList', PxClipboardNote);
export const Gauge = icon('Gauge', PxSpeedMedium);
export const Share = icon('Share', PxShare);
export const Rss = icon('Rss', PxRss);
export const MessageCircleQuestion = icon('MessageCircleQuestion', PxCircleQuestion);
export const Ellipsis = icon('Ellipsis', PxMoreHorizontal);
export const Luggage = icon('Luggage', PxSuitcase);
export const Palmtree = icon('Palmtree', PxSunglasses);

// Icons with a filled state.
export const Star = drawn(
  'Star',
  'M5 20H8V22H3V16H5V20ZM21 22H16V20H19V16H21V22ZM10 20H8V18H10V20ZM16 20H14V18H16V20ZM14 18H10V16H14V18ZM7 16H5V13H7V16ZM19 16H17V13H19V16ZM5 13H3V11H5V13ZM21 13H19V11H21V13ZM9 9H3V11H1V7H9V9ZM23 11H21V9H15V7H23V11ZM11 7H9V3H11V7ZM15 7H13V3H15V7ZM13 3H11V1H13V3Z',
  'M11 3h2v1h-2zM11 4h2v1h-2zM11 5h2v1h-2zM11 6h2v1h-2zM9 7h6v1h-6zM9 8h6v1h-6zM3 9h18v1h-18zM3 10h18v1h-18zM5 11h14v1h-14zM5 12h14v1h-14zM7 13h10v1h-10zM7 14h10v1h-10zM7 15h10v1h-10zM5 16h5v1h-5zM14 16h5v1h-5zM5 17h5v1h-5zM14 17h5v1h-5zM5 18h3v1h-3zM16 18h3v1h-3zM5 19h3v1h-3zM16 19h3v1h-3z',
);
export const Heart = drawn(
  'Heart',
  'M13 22h-2v-2h2v2Zm-2-2H9v-2h2v2Zm4 0h-2v-2h2v2Zm-6-2H7v-2h2v2Zm8 0h-2v-2h2v2ZM7 16H5v-2h2v2Zm12 0h-2v-2h2v2ZM5 14H3v-2h2v2Zm16 0h-2v-2h2v2ZM3 12H1V6h2v6Zm20 0h-2V6h2v6ZM13 8h-2V6h2v2ZM5 6H3V4h2v2Zm6 0H9V4h2v2Zm4 0h-2V4h2v2Zm6 0h-2V4h2v2ZM9 4H5V2h4v2Zm10 0h-4V2h4v2Z',
  'M5 4h4v1h-4zM15 4h4v1h-4zM5 5h4v1h-4zM15 5h4v1h-4zM3 6h8v1h-8zM13 6h8v1h-8zM3 7h8v1h-8zM13 7h8v1h-8zM3 8h18v1h-18zM3 9h18v1h-18zM3 10h18v1h-18zM3 11h18v1h-18zM5 12h14v1h-14zM5 13h14v1h-14zM7 14h10v1h-10zM7 15h10v1h-10zM9 16h6v1h-6zM9 17h6v1h-6zM11 18h2v1h-2zM11 19h2v1h-2z',
);
export const Bookmark = drawn(
  'Bookmark',
  'M6 2h12v2H6zM4 4h2v18H4zm14 0h2v18h-2zm-2 16h2v2h-2zm-2-2h2v2h-2zm-8 2h2v2H6zm2-2h2v2H8zm2-2h4v2h-4z',
  'M6 4h12v1h-12zM6 5h12v1h-12zM6 6h12v1h-12zM6 7h12v1h-12zM6 8h12v1h-12zM6 9h12v1h-12zM6 10h12v1h-12zM6 11h12v1h-12zM6 12h12v1h-12zM6 13h12v1h-12zM6 14h12v1h-12zM6 15h12v1h-12zM6 16h4v1h-4zM14 16h4v1h-4zM6 17h4v1h-4zM14 17h4v1h-4zM6 18h2v1h-2zM16 18h2v1h-2zM6 19h2v1h-2zM16 19h2v1h-2z',
);
export const Play = drawn(
  'Play',
  'M15 11h-2V9h2zm0 4h-2v-2h2zm-2 2h-2v-2h2zm0-8h-2V7h2zm-2-2H9V5h2zM9 21H7V3h2zm6-8h2v-2h-2zm-6 4h2v2H9z',
  'M9 7h2v1h-2zM9 8h2v1h-2zM9 9h4v1h-4zM9 10h4v1h-4zM9 11h6v1h-6zM9 12h6v1h-6zM9 13h4v1h-4zM9 14h4v1h-4zM9 15h2v1h-2zM9 16h2v1h-2z',
);

// Drawn here on the same 2px grid, because the set has no match.
export const ArrowUpRight = drawn('ArrowUpRight', 'M8 5h11v2H8zM17 7h2v9h-2zM15 7h2v2h-2zM13 9h2v2h-2zM11 11h2v2h-2zM9 13h2v2H9zM7 15h2v2H7zM5 17h2v2H5z');
export const TrendingDown = drawn('TrendingDown', 'M2 6h2v1h-2zM2 7h2v1h-2zM4 8h2v1h-2zM12 8h2v1h-2zM4 9h2v1h-2zM12 9h2v1h-2zM6 10h2v1h-2zM10 10h2v1h-2zM14 10h2v1h-2zM20 10h2v1h-2zM6 11h2v1h-2zM10 11h2v1h-2zM14 11h2v1h-2zM20 11h2v1h-2zM8 12h2v1h-2zM16 12h2v1h-2zM20 12h2v1h-2zM8 13h2v1h-2zM16 13h2v1h-2zM20 13h2v1h-2zM18 14h4v1h-4zM18 15h4v1h-4zM14 16h8v1h-8zM14 17h8v1h-8z');
export const CheckCircle = drawn('CheckCircle', 'M6 2h12v2H6zm0 18h12v2H6zM2 6h2v12H2zm18 0h2v12h-2zm-2-2h2v2h-2zm0 14h2v2h-2zM4 4h2v2H4zm0 14h2v2H4zM7 11h2v2H7zM9 13h2v2H9zM11 11h2v2h-2zM13 9h2v2h-2zM15 7h2v2h-2z');
export const CheckCircle2 = drawn('CheckCircle2', 'M6 2h12v2H6zm0 18h12v2H6zM2 6h2v12H2zm18 0h2v12h-2zm-2-2h2v2h-2zm0 14h2v2h-2zM4 4h2v2H4zm0 14h2v2H4zM7 11h2v2H7zM9 13h2v2H9zM11 11h2v2h-2zM13 9h2v2h-2zM15 7h2v2h-2z');
export const XCircle = drawn('XCircle', 'M6 2h12v2H6zm0 18h12v2H6zM2 6h2v12H2zm18 0h2v12h-2zm-2-2h2v2h-2zm0 14h2v2h-2zM4 4h2v2H4zm0 14h2v2H4zM8 8h2v2H8zM10 10h2v2h-2zM12 12h2v2h-2zM14 14h2v2h-2zM14 8h2v2h-2zM12 10h2v2h-2zM10 12h2v2h-2zM8 14h2v2H8z');
export const CircleDashed = drawn('CircleDashed', 'M9 2h6v2H9zM9 20h6v2H9zM2 9h2v6H2zM20 9h2v6h-2zM4 4h2v2H4zM18 4h2v2h-2zM4 18h2v2H4zM18 18h2v2h-2z');
export const Plane = drawn('Plane', 'M10 0h4v2h-4zM10 2h4v2h-4zM10 4h4v2h-4zM8 6h8v2h-8zM4 8h16v2h-16zM0 10h24v2h-24zM10 12h4v2h-4zM10 14h4v2h-4zM10 16h4v2h-4zM6 18h12v2h-12zM10 20h4v2h-4z');
export const TrainFront = drawn('TrainFront', 'M4 0h16v2h-16zM2 2h2v2h-2zM20 2h2v2h-2zM2 4h2v2h-2zM6 4h12v2h-12zM20 4h2v2h-2zM2 6h2v2h-2zM6 6h2v2h-2zM16 6h2v2h-2zM20 6h2v2h-2zM2 8h2v2h-2zM6 8h12v2h-12zM20 8h2v2h-2zM2 10h2v2h-2zM20 10h2v2h-2zM2 12h2v2h-2zM6 12h2v2h-2zM16 12h2v2h-2zM20 12h2v2h-2zM2 14h2v2h-2zM20 14h2v2h-2zM4 16h16v2h-16zM6 18h2v2h-2zM16 18h2v2h-2zM4 20h16v2h-16zM2 22h2v2h-2zM20 22h2v2h-2z');
export const CircleCheck = CheckCircle;

/* Pixelarticons has Z over A only, and its two-way chevrons all point outwards. */
export const ArrowDownAZ = drawn(
  'ArrowDownAZ',
  'M5 2h4v2H5zM3 4h2v7H3zm6 0h2v7H9zM5 7h4v2H5zM3 13h8v2H3zm6 2h2v2H9zm-2 2h2v2H7zm-2 2h2v2H5zm-2 0h2v2H3zm0 1h8v2H3zM16 3h2v17h-2zm-2 13h2v2h-2zm-2-2h2v2h-2zm6 2h2v2h-2zm2-2h2v2h-2z',
);
export const ChevronsDownUp = drawn(
  'ChevronsDownUp',
  'M7 3h2v2H7zm2 2h2v2H9zm2 2h2v2h-2zm2-2h2v2h-2zm2-2h2v2h-2zM11 15h2v2h-2zm-2 2h2v2H9zm4 0h2v2h-2zm-6 2h2v2H7zm8 0h2v2h-2z',
);
