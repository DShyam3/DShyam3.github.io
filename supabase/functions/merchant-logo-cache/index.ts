import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8'
import { startBackfill, type BackfillRun } from '../_shared/backfill.ts'
import { requireAdmin } from '../_shared/require-admin.ts'
import { isServiceRoleRequest } from '../_shared/service-role.ts'
import { corsOriginHeader } from '../_shared/site-origins.ts'
import { selectAllPages } from '../_shared/select-all-pages.ts'
import { createUsageBatcher } from '../_shared/api-usage.ts'
import { readCapped } from '../_shared/read-capped.ts'
import { ownAppArtwork, pngWidth } from '../_shared/logo-sources.ts'

type UsageBatcher = ReturnType<typeof createUsageBatcher>

// Route C of the transaction-logo work: resolve a merchant's mark ONCE,
// server-side, and cache it in our own bucket.
//
// The version of this that lives in the browser -- <img src="logohost/tesco">
// -- is the one to avoid. It hands a third party a live feed of where this
// user shops, with their IP and a referrer, one request per rendered row.
// Spend history is precisely what the project's projection rules say never
// leaves the allowlist. Done here instead, an outside host learns only that
// somebody once asked about a brand, with no user attached and no repeat.
//
// What DOES leave this server is a brand's public name or domain, from the
// tables below.
// A merchant that table does not name -- a person, or a one-off shop that says
// something about its customer -- is never asked about, and nothing from the
// bank's own description is sent.
//
// SSRF: ALLOWED_HOST names every host this function will touch. Nothing in the
// request body names a host, a URL or a path; if it ever does, this becomes an
// open proxy sitting on the service role key.

function buildCorsHeaders(req: Request) {
  return {
    ...corsOriginHeader(req),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  }
}

// Mirror of normaliseMerchant/merchantSlug in src/lib/finance/merchant.ts.
// Deno cannot import from src/, so this is a hand-maintained copy -- the same
// arrangement watchlist-cron-sync documents. Change both together, or a
// merchant will cache under one slug and be looked up under another.
const PROCESSOR_PREFIX = /^(paypal|pp|sq|sqc|sumup|zettle|iz|izettle|stripe|klarna|wpy|worldpay|tsys)\s*\*+\s*/

const PLAIN_LETTER: Record<string, string> = { ß: 'ss', ø: 'o', æ: 'ae', œ: 'oe', ł: 'l', đ: 'd' }

const unaccented = (text: string): string =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[ßøæœłđ]/g, letter => PLAIN_LETTER[letter]!)

// Mirror of withoutRunInNumber in the same file.
const withoutRunInNumber = (raw: string): string =>
  raw.trim().replace(/^\d{6,}(?=[a-z])/i, '').replace(/^((?:\w+\s*\*\s*)?[a-z]{4,})\d{4,}(?![a-z\d])/i, '$1')

const merchantSlug = (raw: string): string =>
  unaccented(raw)
    .trim()
    .replace(PROCESSOR_PREFIX, '')
    .replace(/['’ʼ]s\b/g, 's')
    .replace(/([\p{L}\p{N}-]+)\.(com|co\.uk|net|org|io|shop)\b/gu, ' $1 ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^\s*www\s+/, '')
    .replace(/\b\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/ /g, '-')

// Alias slug to canonical slug. Mirror of the alias columns in
// src/lib/finance/merchant-directory.ts -- same hand-maintained-copy rule.
const MERCHANT_ALIASES: Record<string, string> = {
  'tesco-stores': 'tesco', 'tesco-express': 'tesco', 'tesco-metro': 'tesco',
  'tesco-superstore': 'tesco',
  'sainsbury-s': 'sainsburys', 'sainsburys-s-mkt': 'sainsburys',
  'sainsburyss-mkts': 'sainsburys', 'sainsburys-local': 'sainsburys', 'j-sainsbury': 'sainsburys',
  'j-sainsbury-plc': 'sainsburys', 'j-sainsburys': 'sainsburys',
  'asda-stores': 'asda', 'asda-superstore': 'asda',
  'wm-morrisons': 'morrisons', 'morrisons-daily': 'morrisons',
  'wm-morrison': 'morrisons', 'w-m-morrison': 'morrisons', 'w-m-morrisons': 'morrisons',
  'w-h-smith': 'whsmith', 'wh-smith': 'whsmith', 'whsmiths': 'whsmith',
  'hmrc-self-assessment': 'hmrc', 'hmrc-paye': 'hmrc', 'hmrc-vat': 'hmrc', 'hmrc-gov-uk': 'hmrc',
  'aldi-stores': 'aldi', 'lidl-gb': 'lidl', 'waitrose-partners': 'waitrose',
  'co-op-group': 'co-op', 'coop': 'co-op', 'the-co-operative': 'co-op',
  'co-op-food': 'co-op',
  'm-s': 'marks-and-spencer', 'marks-spencer': 'marks-and-spencer',
  'm-s-simply-food': 'marks-and-spencer',
  'iceland-foods': 'iceland',
  'amazon-co-uk': 'amazon', 'amznmktplace': 'amazon',
  'amazon-mktplace': 'amazon', 'amazon-marketplace': 'amazon',
  'amzn-mktp': 'amazon',
  'johnlewis': 'john-lewis', 'boots-uk': 'boots', 'b-and-q': 'b-q', 'bq-warehouse': 'b-q',
  'currys-pc-world': 'currys', 'h-and-m': 'h-m', 'hennes-mauritz': 'h-m',
  'apple-store': 'apple', 'apple-bill': 'apple',
  'justeat': 'just-eat', 'ubereats': 'uber-eats',
  'uber-trip': 'uber', 'uber-bv': 'uber', 'ubr': 'uber', 'bolt-eu': 'bolt',
  'mcdonald-s': 'mcdonalds', 'mc-donalds': 'mcdonalds',
  'pret': 'pret-a-manger', 'costa-coffee': 'costa',
  'starbucks-coffee': 'starbucks', 'nando-s': 'nandos',
  'tfl-travel': 'tfl', 'tfl-travel-ch': 'tfl', 'transport-for-london': 'tfl',
  'thetrainline': 'trainline', 'great-western-railway': 'gwr',
  'britishairways': 'british-airways',
  'netflix-com': 'netflix', 'spotify-uk': 'spotify',
  'disneyplus': 'disney-plus', 'disney': 'disney-plus',
  'google-youtube': 'youtube', 'youtube-premium': 'youtube',
  'steam-games': 'steam', 'steamgames': 'steam', 'valve': 'steam',
  'playstation-network': 'playstation', 'sony-playstation': 'playstation',
  'ee-limited': 'ee', 'o2-uk': 'o2', 'telefonica-o2': 'o2', 'h3g-uk': 'three',
  'bt-group': 'bt', 'sky-uk': 'sky', 'sky-digital': 'sky',
  'virginmedia': 'virgin-media', 'octopus': 'octopus-energy',
  'britishgas': 'british-gas', 'tv-licence': 'tv-licensing',
  'pure-gym': 'puregym', 'the-gym-group': 'thegym',
  'burgerking': 'burger-king', 'domino-s': 'dominos', 'dominos-pizza': 'dominos',
  'nhs-prescription': 'nhs', 'royalmail': 'royal-mail',
  'amex': 'american-express', 'americanexpress': 'american-express',
  'costco-wholesale': 'costco', 'b-and-m': 'b-m', 'wilko-retail': 'wilko',
  't-k-maxx': 'tk-maxx', 'tkmaxx': 'tk-maxx', 'sportsdirect': 'sports-direct',
  'j-d-wetherspoon': 'wetherspoon', 'jd-wetherspoon': 'wetherspoon',
  'jd-wetherspoons': 'wetherspoon', 'wetherspoons': 'wetherspoon',
  'lloyds-no': 'wetherspoon', 'revolution-bar': 'revolution-bars',
  'papajohns': 'papa-johns', 'papajohn-s': 'papa-johns',
  'vue-cinemas': 'vue', 'myvue': 'vue', 'holidayextras': 'holiday-extras',
  'lloyds-bank': 'lloyds', 'club-lloyds': 'lloyds', 'b-card': 'barclaycard', 'trading-uk': 'trading212', 'trading-twoonetwo': 'trading212',
  'mytutorweb': 'mytutor', 'santandercards': 'santander', 'sei-master-trust': 'sei',
  'tm-ticketmasteruk': 'ticketmaster', 'ticketmastr': 'ticketmaster', 'booking-com': 'booking', 'chatgpt': 'openai',
  'albert-schloss': 'alberts-schloss', 'ben-jerrys': 'ben-and-jerrys', 'caff-nero': 'caffe-nero',
  'circuit-go': 'circuit-laundry', 'circuit-uk-app': 'circuit-laundry', 'clarks-shoes': 'clarks',
  'currysgroup': 'currys', 'david-lloyd-leisure': 'david-lloyd-clubs', 'dojo-big-easy': 'big-easy',
  'e-on-next': 'e-on', 'edf-energy': 'edf', 'eggfree-cake-box': 'cake-box',
  'emirates-airline': 'emirates', 'emirates-airlines': 'emirates', 'eon': 'e-on', 'eon-next': 'e-on',
  'everyman-cinemas': 'everyman-cinema', 'first-essex-bus': 'first-bus', 'forest-bike': 'forest',
  'forest-bikes': 'forest', 'forest-london': 'forest', 'fortnum-mason': 'fortnum-and-mason',
  'frankie-bennys': 'frankie-and-bennys', 'gail-s-bakery': 'gails', 'gails-bakery': 'gails',
  'german-doner-kebab': 'gdk', 'hello-fresh': 'hellofresh', 'hilton-hotel': 'hilton',
  'hilton-hotels': 'hilton', 'holland-barrett': 'holland-and-barrett', 'hotel-at-booking': 'booking',
  'hotel-on-booking': 'booking', 'ica-supermarket': 'ica', 'joe-the-juice': 'joe-and-the-juice',
  'leon-restaurants': 'leon', 'levis-store': 'levis', 'lime-limepass': 'lime', 'lime-ride': 'lime',
  'lime-rides': 'lime', 'london-overground': 'tfl',
  'lords-marylebone-cricket': 'marylebone-cricket-club', 'lul-ticket-machine': 'tfl',
  'lush-cosmetics': 'lush', 'mitchells-and-butlonline': 'mitchells-and-butlers',
  'national-car-parks': 'ncp', 'next-directory': 'next-retail', 'next-online': 'next-retail',
  'nisa-local': 'nisa', 'nx-bus': 'national-express', 'ovo-energy': 'ovo',
  'picturehouse-cinemas': 'picturehouse', 'pizzaexpress': 'pizza-express',
  'premier-express': 'premier-stores', 'premier-grocery-stores': 'premier-stores',
  'prime-video': 'amazon', 'pull-and-bear': 'pull-bear', 'reading-transport': 'reading-buses',
  'scottishpower': 'scottish-power', 'seetickets': 'see-tickets', 'showcase-cinema': 'showcase-cinemas',
  'slc-disbursements': 'student-loans-company', 'slc-receipts': 'student-loans-company',
  'smyths-toys': 'smyths', 'southern-co-op': 'co-op', 'starling': 'starling-bank',
  'stgcoach': 'stagecoach', 'swrailway': 'south-western-railway', 'the-blues-kitchen': 'blues-kitchen',
  'the-london-eye': 'london-eye', 'the-national-lottery': 'national-lottery',
  'the-open-university': 'open-university', 'thepihut': 'the-pi-hut', 'ticketmaste': 'ticketmaster',
  'toogoodtogo': 'too-good-to-go', 'u-p-s-u': 'upsu', 'univ-of-plymouth': 'university-of-plymouth',
  'university-of-plymplymouth': 'university-of-plymouth', 'vueentertai': 'vue', 'wise-payments': 'wise',
  'stadtsparkasse-muenche': 'stadtsparkasse-munchen',
  'stadtsparkasse-muenchen': 'stadtsparkasse-munchen',
  'koelner-verkehrs-betri': 'kolner-verkehrs-betriebe',
  'koelner-verkehrs-betriebe': 'kolner-verkehrs-betriebe', 'mvg-handy-ticket': 'mvg',
  'muenchner-verkehrsgese': 'mvg', 'muenchner-verkehrsgesellschaft': 'mvg',
  'munchner-verkehrsgesellschaft': 'mvg', 'tra-budgetair': 'budgetair',
  'butlers-chocolates': 'butlers-chocolate', 'db-automat': 'deutsche-bahn',
  'edgbaston-cric': 'edgbaston-cricket', 'festival-exit': 'exit-festival',
  'gatwickairport': 'gatwick-airport', 'globus-geneve': 'globus', 'int-l-www-groupon': 'groupon',
  'heavenly-desserts': 'heavenlydesserts', 'jameson-irish-whiskey': 'jameson-whiskey',
  'dojo-kokoro': 'kokoro', 'dojo-lina-stores': 'lina-stores', 'miller-carter': 'miller-and-carter',
  'sp-montbell': 'montbell', 'muc-airport': 'munich-airport', 'pepe-s-piri': 'pepes-piri-piri',
  'cff-geneve': 'sbb', 'sl-stockholm': 'stockholm-transport',
  'perfumesho': 'the-perfume-shop', 'suri-suri': 'trysuri', 'sp-suri': 'trysuri',
  'sp-www-trysuri': 'trysuri', 'ageas-bowl': 'utilita-bowl', 'vasamuseets': 'vasamuseet',
  'adidasuk': 'adidas', 'adidasuklim': 'adidas', 'adidasukli': 'adidas', 'adidaswww': 'adidas',
  'int-l-apple': 'apple', 'argosdirec': 'argos', 'int-l-bookingcom': 'booking', 'bookingcom': 'booking',
  'bookingcoml': 'booking', 'sp-cake-box': 'cake-box', 'decathlonu': 'decathlon', 'int-l-ee': 'ee',
  'payward': 'kraken', 'newlookltd': 'new-look', 'papajohnsg': 'papa-johns',
  'sportsdire': 'sports-direct', 'int-l-uber': 'uber', 'vueenterta': 'vue',
  'team-sport-kartingfarnham': 'teamsport', 'arc-teryx': 'arcteryx', 'lets-do-this': 'letsdothis',
  'ole-steen': 'ole-and-steen', 'vasa-museum': 'vasamuseet', 'the-ivy-winchester': 'the-ivy-collection',
  'kokoro-london': 'kokoro', 'padella-soho': 'padella', 'timpson-ltd': 'timpson', 'illy-caffe': 'illy',
}

/**
 * Every brand the directory names, with the domain that identifies it. The
 * keys mirror the canonical column in src/lib/finance/merchant-directory.ts.
 *
 * Stated, never searched for. Brand search is fuzzy and never answers "no such
 * brand": `co op` came back as a Kenyan bank, `hmrc` as a photo of a toy car.
 * A stated domain can only be the brand's. A few are not the UK site: those
 * hold the better icon.
 *
 * Server-side only: the browser resolves logos by slug and never needs a
 * domain, so unlike the alias table the domains are not mirrored in src/.
 */
const MERCHANT_DOMAINS: Record<string, string> = {
  'tesco': 'tesco.com', 'sainsburys': 'sainsburys.co.uk', 'asda': 'asda.com',
  'morrisons': 'morrisons.com', 'aldi': 'aldi.co.uk', 'lidl': 'lidl.co.uk', 'waitrose': 'waitrose.com',
  'co-op': 'coop.co.uk', 'marks-and-spencer': 'marksandspencer.com', 'iceland': 'iceland.co.uk',
  'amazon': 'amazon.com', 'ebay': 'ebay.com', 'argos': 'argos.co.uk', 'whsmith': 'whsmith.co.uk',
  'john-lewis': 'johnlewis.com', 'ikea': 'ikea.com', 'boots': 'boots.com', 'screwfix': 'screwfix.com',
  'b-q': 'diy.com', 'currys': 'currys.co.uk', 'zara': 'zara.com', 'h-m': 'hm.com',
  'uniqlo': 'uniqlo.co.jp', 'apple': 'apple.com', 'deliveroo': 'deliveroo.co.uk',
  'just-eat': 'just-eat.co.uk', 'uber-eats': 'ubereats.com', 'uber': 'uber.com', 'bolt': 'bolt.eu',
  'mcdonalds': 'mcdonalds.com', 'greggs': 'greggs.co.uk', 'pret-a-manger': 'pret.com',
  'costa': 'costa.co.uk', 'starbucks': 'starbucks.com', 'nandos': 'nandos.com',
  'wagamama': 'wagamama.com', 'subway': 'subway.com', 'kfc': 'kfc.com',
  'burger-king': 'bk.com', 'dominos': 'dominos.co.uk', 'tfl': 'tfl.gov.uk',
  'trainline': 'trainline.com', 'national-rail': 'nationalrail.co.uk', 'lner': 'lner.co.uk',
  'gwr': 'gwr.com', 'shell': 'shell.com', 'bp': 'bp.com', 'esso': 'esso.co.uk',
  'ryanair': 'ryanair.com', 'easyjet': 'easyjet.com', 'british-airways': 'britishairways.com',
  'netflix': 'netflix.com', 'spotify': 'spotify.com', 'disney-plus': 'disneyplus.com',
  'youtube': 'youtube.com', 'steam': 'store.steampowered.com', 'playstation': 'playstation.com',
  'nintendo': 'nintendo.com', 'audible': 'audible.co.uk', 'vodafone': 'vodafone.com',
  'ee': 'ee.co.uk', 'o2': 'o2.co.uk', 'three': 'three.co.uk', 'bt': 'bt.com', 'sky': 'sky.com',
  'virgin-media': 'virginmedia.com', 'octopus-energy': 'octopus.energy',
  'british-gas': 'britishgas.co.uk', 'thames-water': 'thameswater.co.uk',
  'tv-licensing': 'tvlicensing.co.uk', 'puregym': 'puregym.com', 'thegym': 'thegymgroup.com',
  'nhs': 'nhs.uk', 'royal-mail': 'royalmail.com', 'american-express': 'americanexpress.com',
  'costco': 'costco.co.uk', 'londis': 'londis.co.uk', 'budgens': 'budgens.co.uk',
  'b-m': 'bmstores.co.uk', 'home-bargains': 'homebargains.co.uk', 'wilko': 'wilko.com',
  'primark': 'primark.com', 'tk-maxx': 'tkmaxx.com', 'sports-direct': 'sportsdirect.com',
  'charles-tyrwhitt': 'charlestyrwhitt.com', 'wetherspoon': 'jdwetherspoon.com',
  'popworld': 'popworldparty.co.uk', 'revolution-bars': 'revolution-bars.co.uk',
  'papa-johns': 'papajohns.com', 'cineworld': 'cineworld.ie', 'vue': 'myvue.com',
  'hostelworld': 'hostelworld.com', 'holiday-extras': 'holidayextras.com', 'lloyds': 'lloydsbank.com',
  'barclaycard': 'barclaycard.co.uk', 'trading212': 'trading212.com', 'freetrade': 'freetrade.io',
  'airbus': 'airbus.com', 'capgemini': 'capgemini.com', 'mytutor': 'mytutor.co.uk',
  'hsbc': 'hsbc.co.uk', 'santander': 'santander.co.uk', 'revolut': 'revolut.com',
  'kraken': 'kraken.com', 'monzo': 'monzo.com', 'chase': 'chase.com', 'vanguard': 'vanguard.com',
  'sei': 'seic.com', 'hmrc': 'gov.uk', 'taco-bell': 'tacobell.co.uk', 'pizza-hut': 'pizzahut.co.uk',
  'franco-manca': 'francomanca.co.uk', 'turtle-bay': 'turtlebay.co.uk',
  'walkabout': 'walkaboutbars.co.uk', 'o-neills': 'oneills.co.uk', 'specsavers': 'specsavers.co.uk',
  'denplan': 'denplan.co.uk', 'everyone-active': 'everyoneactive.com', 'asos': 'asos.com',
  'adidas': 'adidas.co.uk', 'vinted': 'vinted.co.uk', 'decathlon': 'decathlon.co.uk',
  'go-outdoors': 'gooutdoors.co.uk', 'homebase': 'homebase.co.uk', 'card-factory': 'cardfactory.co.uk',
  'world-duty-free': 'worlddutyfree.com', 'ticketmaster': 'ticketmaster.co.uk', 'fixr': 'fixr.co',
  'wizz-air': 'wizzair.com', 'booking': 'booking.com', 'stagecoach': 'stagecoachbus.com',
  'lothian-buses': 'lothianbuses.com', 'ringgo': 'ringgo.co.uk', 'apcoa': 'apcoa.co.uk',
  'lebara': 'lebara.co.uk', 'openai': 'openai.com', 'anthropic': 'anthropic.com',
  'cursor': 'cursor.com', 'google': 'google.com', 'cloudflare': 'cloudflare.com',
  'adobe': 'adobe.com', 'affinity-water': 'affinitywater.co.uk', 'air-france': 'airfrance.com',
  'air-india': 'airindia.com', 'airbnb': 'airbnb.com', 'albert-heijn': 'ah.nl',
  'alberts-schloss': 'albertsschloss.co.uk', 'aliexpress': 'aliexpress.com',
  'all-bar-one': 'allbarone.co.uk', 'anglian-water': 'anglianwater.co.uk',
  'anytime-fitness': 'anytimefitness.co.uk', 'applegreen': 'applegreenstores.com',
  'arlanda-express': 'arlandaexpress.com', 'arriva': 'arrivabus.co.uk',
  'ask-italian': 'askitalian.co.uk', 'asus': 'asus.com', 'autogrill': 'autogrill.com',
  'avanti-west-coast': 'avantiwestcoast.co.uk', 'aviva': 'aviva.co.uk', 'axa': 'axa.co.uk',
  'back-market': 'backmarket.co.uk', 'barclays': 'barclays.co.uk', 'be-at-one': 'beatone.co.uk',
  'beefeater': 'beefeater.co.uk', 'bella-italia': 'bellaitalia.co.uk', 'ben-and-jerrys': 'benjerry.com',
  'best-buy': 'bestbuy.com', 'bet365': 'bet365.com', 'big-easy': 'bigeasy.co.uk',
  'black-sheep-coffee': 'leavetheherdbehind.com', 'blank-street': 'blankstreet.com',
  'blues-kitchen': 'theblueskitchen.com', 'boohoo': 'boohoo.com', 'bupa': 'bupa.co.uk',
  'caffe-nero': 'caffenero.com', 'cake-box': 'cakebox.com', 'calvin-klein': 'calvinklein.com',
  'canva': 'canva.com', 'carhartt': 'carhartt-wip.com', 'carrefour': 'carrefour.com',
  'cex': 'webuy.com', 'chanel': 'chanel.com', 'chipotle': 'chipotle.com',
  'chopstix': 'chopstixnoodles.co.uk', 'circuit-laundry': 'circuit.co.uk', 'clarks': 'clarks.com',
  'coinbase': 'coinbase.com', 'david-lloyd-clubs': 'davidlloyd.co.uk', 'dazn': 'dazn.com',
  'de-vere': 'devere.co.uk', 'debenhams': 'debenhams.com', 'depop': 'depop.com', 'dfds': 'dfds.com',
  'dfs': 'dfs.co.uk', 'dice-fm': 'dice.fm', 'direct-ferries': 'directferries.co.uk',
  'direct-line': 'directline.com', 'discord': 'discord.com', 'dishoom': 'dishoom.com',
  'dott': 'ridedott.com', 'dpd': 'dpd.co.uk', 'dropbox': 'dropbox.com', 'dunelm': 'dunelm.com',
  'dunkin': 'dunkindonuts.com', 'duolingo': 'duolingo.com', 'dvla': 'gov.uk', 'e-on': 'eonenergy.com',
  'edf': 'edfenergy.com', 'emirates': 'emirates.com', 'end-clothing': 'endclothing.com',
  'enterprise-rent-a-car': 'enterprise.co.uk', 'epic-games': 'epicgames.com', 'etsy': 'etsy.com',
  'eurostar': 'eurostar.com', 'eventim': 'eventim.co.uk', 'everyman-cinema': 'everymancinema.com',
  'evri': 'evri.com', 'expedia': 'expedia.co.uk', 'farmfoods': 'farmfoods.co.uk',
  'fatsoma': 'fatsoma.com', 'figma': 'figma.com', 'first-bus': 'firstbus.co.uk',
  'five-guys': 'fiveguys.co.uk', 'flixbus': 'flixbus.co.uk', 'flywire': 'flywire.com',
  'foot-locker': 'footlocker.co.uk', 'footasylum': 'footasylum.com', 'forest': 'forest.me',
  'forest-holidays': 'forestholidays.co.uk', 'fortnum-and-mason': 'fortnumandmason.com',
  'frankie-and-bennys': 'frankieandbennys.com', 'gails': 'gails.com', 'gdk': 'germandonerkebab.com',
  'getyourguide': 'getyourguide.com', 'giffgaff': 'giffgaff.com', 'github': 'github.com',
  'global-blue': 'globalblue.com', 'godiva': 'godiva.com', 'gousto': 'gousto.co.uk',
  'grape-tree': 'grapetree.co.uk', 'greater-anglia': 'greateranglia.co.uk',
  'greene-king': 'greeneking.co.uk', 'grosvenor-casinos': 'grosvenorcasinos.com',
  'gymshark': 'gymshark.com', 'habitat': 'habitat.co.uk', 'halfords': 'halfords.com',
  'hargreaves-lansdown': 'hl.co.uk', 'harvester': 'harvester.co.uk', 'hellofresh': 'hellofresh.co.uk',
  'hertz': 'hertz.co.uk', 'hilton': 'hilton.com', 'hobbycraft': 'hobbycraft.co.uk',
  'holiday-inn': 'holidayinn.com', 'holland-and-barrett': 'hollandandbarrett.com',
  'hollister': 'hollisterco.com', 'honest-burgers': 'honestburgers.co.uk',
  'hotel-chocolat': 'hotelchocolat.com', 'house-of-fraser': 'houseoffraser.co.uk', 'hozah': 'hozah.com',
  'hyperoptic': 'hyperoptic.com', 'ica': 'ica.se', 'id-mobile': 'idmobile.co.uk',
  'inpost': 'inpost.co.uk', 'investengine': 'investengine.com', 'itsu': 'itsu.com',
  'jd-sports': 'jdsports.co.uk', 'jet2': 'jet2.com', 'joe-and-the-juice': 'joejuice.com',
  'justpark': 'justpark.com', 'keysight': 'keysight.com', 'kickstarter': 'kickstarter.com',
  'klm': 'klm.com', 'klook': 'klook.com', 'knoops': 'knoops.co.uk', 'krispy-kreme': 'krispykreme.co.uk',
  'kwik-fit': 'kwik-fit.com', 'lacoste': 'lacoste.com', 'las-iguanas': 'iguanas.co.uk',
  'lego': 'lego.com', 'leon': 'leon.co', 'levis': 'levi.com', 'lime': 'li.me',
  'linkedin': 'linkedin.com', 'london-eye': 'londoneye.com', 'lovable': 'lovable.dev',
  'lufthansa': 'lufthansa.com', 'lululemon': 'lululemon.co.uk', 'lush': 'lush.com',
  'malaysia-airlines': 'malaysiaairlines.com', 'marylebone-cricket-club': 'lords.org',
  'matalan': 'matalan.co.uk', 'megabus': 'uk.megabus.com', 'menkind': 'menkind.co.uk',
  'mercadona': 'mercadona.es', 'microsoft': 'microsoft.com', 'mitchells-and-butlers': 'mbplc.com',
  'moonpig': 'moonpig.com', 'muji': 'muji.com', 'myprotein': 'myprotein.com',
  'national-express': 'nationalexpress.com', 'national-lottery': 'national-lottery.co.uk',
  'national-trust': 'nationaltrust.org.uk', 'nationwide': 'nationwide.co.uk', 'natwest': 'natwest.com',
  'ncp': 'ncp.co.uk', 'new-balance': 'newbalance.co.uk', 'new-look': 'newlook.com',
  'next-retail': 'next.co.uk', 'nike': 'nike.com', 'nisa': 'nisalocally.co.uk',
  'nordvpn': 'nordvpn.com', 'nuffield-health': 'nuffieldhealth.com', 'ocado': 'ocado.com',
  'odeon': 'odeon.co.uk', 'one-stop': 'onestop.co.uk',
  'open-university': 'open.ac.uk', 'ovo': 'ovoenergy.com', 'parcelforce': 'parcelforce.com',
  'parkingeye': 'parkingeye.co.uk', 'patreon': 'patreon.com', 'paybyphone': 'paybyphone.co.uk',
  'paypal': 'paypal.com', 'pets-at-home': 'petsathome.com', 'picturehouse': 'picturehouses.com',
  'pizza-express': 'pizzaexpress.com', 'playtomic': 'playtomic.io', 'plusnet': 'plus.net',
  'plymouth-citybus': 'plymouthbus.co.uk', 'popeyes': 'popeyesuk.com',
  'post-office': 'postoffice.co.uk', 'poundland': 'poundland.co.uk', 'premier-inn': 'premierinn.com',
  'premier-stores': 'premier-stores.co.uk', 'prettylittlething': 'prettylittlething.com',
  'prezzo': 'prezzo.co.uk', 'pull-bear': 'pullandbear.com', 'puma': 'puma.com',
  'qatar-airways': 'qatarairways.com', 'railcard': 'railcard.co.uk', 'ralph-lauren': 'ralphlauren.com',
  'reading-buses': 'reading-buses.co.uk', 'resident-advisor': 'ra.co', 'rewe': 'rewe.de',
  'river-island': 'riverisland.com', 'roadchef': 'roadchef.com', 'robinhood': 'robinhood.com',
  'rs-components': 'rs-online.com', 'savers': 'savers.co.uk', 'schuh': 'schuh.co.uk',
  'scotrail': 'scotrail.co.uk', 'scottish-power': 'scottishpower.co.uk',
  'see-tickets': 'seetickets.com', 'selfridges': 'selfridges.com', 'sephora': 'sephora.co.uk',
  'severn-trent': 'stwater.co.uk', 'shake-shack': 'shakeshack.com', 'shein': 'shein.co.uk',
  'showcase-cinemas': 'showcasecinemas.co.uk', 'simmons-bars': 'simmonsbars.co.uk',
  'skechers': 'skechers.co.uk', 'skyscanner': 'skyscanner.net',
  'slug-and-lettuce': 'slugandlettuce.co.uk', 'smyths': 'smythstoys.com', 'sony': 'sony.co.uk',
  'south-western-railway': 'southwesternrailway.com', 'southampton-football-club': 'southamptonfc.com',
  'southeastern': 'southeasternrailway.co.uk', 'southern-water': 'southernwater.co.uk',
  'spar': 'spar.co.uk', 'starling-bank': 'starlingbank.com', 'strava': 'strava.com',
  'stubhub': 'stubhub.co.uk', 'student-loans-company': 'slc.co.uk', 'sunglass-hut': 'sunglasshut.com',
  'superdrug': 'superdrug.com', 'superdry': 'superdry.com', 'talktalk': 'talktalk.co.uk',
  'temu': 'temu.com', 'tenpin': 'tenpin.co.uk', 'texaco': 'texaco.co.uk',
  'tgi-fridays': 'tgifridays.co.uk', 'thameslink': 'thameslinkrailway.com',
  'the-body-shop': 'thebodyshop.com', 'the-north-face': 'thenorthface.com',
  'the-pi-hut': 'thepihut.com', 'the-range': 'therange.co.uk', 'the-works': 'theworks.co.uk',
  'ticketweb': 'ticketweb.uk', 'tim-hortons': 'timhortons.co.uk',
  'tiqets': 'tiqets.com', 'toby-carvery': 'tobycarvery.co.uk', 'tommy-hilfiger': 'tommy.com',
  'tonys-chocolonely': 'tonyschocolonely.com', 'too-good-to-go': 'toogoodtogo.com',
  'toolstation': 'toolstation.com', 'topgolf': 'topgolf.com', 'tortilla': 'tortilla.co.uk',
  'trainpal': 'mytrainpal.com', 'travelodge': 'travelodge.co.uk',
  'travis-perkins': 'travisperkins.co.uk', 'trenitalia': 'trenitalia.com',
  'trentbarton': 'trentbarton.co.uk', 'tsb': 'tsb.co.uk', 'tui': 'tui.co.uk', 'twitch': 'twitch.tv',
  'ucl': 'ucl.ac.uk', 'university-of-plymouth': 'plymouth.ac.uk', 'upsu': 'upsu.com',
  'urban-outfitters': 'urbanoutfitters.com', 'virgin-active': 'virginactive.co.uk',
  'virgin-atlantic': 'virginatlantic.com', 'voxi': 'voxi.co.uk', 'vueling': 'vueling.com',
  'walmart': 'walmart.com', 'wasabi': 'wasabi.uk.com', 'waterstones': 'waterstones.com',
  'wayfair': 'wayfair.co.uk', 'welcome-break': 'welcomebreak.co.uk', 'wendys': 'wendys.com',
  'whole-foods-market': 'wholefoodsmarket.com', 'wickes': 'wickes.co.uk', 'wingstop': 'wingstop.co.uk',
  'wise': 'wise.com', 'xbox': 'xbox.com', 'xsolla': 'xsolla.com', 'yo-sushi': 'yosushi.com',
  'zipcar': 'zipcar.com', 'zizzi': 'zizzi.co.uk',
  'stadtsparkasse-munchen': 'sskm.de', 'kolner-verkehrs-betriebe': 'kvb.koeln', 'mvg': 'mvg.de',
  'amorino': 'amorino.com', 'arcteryx': 'arcteryx.com', 'atac': 'atac.roma.it',
  'avolta': 'avoltaworld.com', 'bellroy': 'bellroy.com', 'belushis': 'belushis.com',
  'bone-daddies': 'bonedaddies.com', 'boojum': 'boojummex.com',
  'britannia-parking': 'britannia-parking.co.uk', 'budgetair': 'budgetair.co.uk',
  'butlers-chocolate': 'butlerschocolates.com', 'carjet': 'carjet.com', 'citipark': 'citipark.co.uk',
  'cults3d': 'cults3d.com', 'deutsche-bahn': 'bahn.de', 'dirty-martini': 'dirtymartini.uk.com',
  'edgbaston-cricket': 'edgbaston.com', 'eggslut': 'eggslut.com', 'eleven': '7-eleven.com',
  'exit-festival': 'exitfest.org', 'familymart': 'family.co.jp', 'fc-porto': 'fcporto.pt',
  'fireaway': 'fireaway.co.uk', 'footshop': 'footshop.com', 'freeprints': 'freeprints.com',
  'gatwick-airport': 'gatwickairport.com', 'globus': 'globus.ch', 'groupon': 'groupon.co.uk',
  'guinness-storehouse': 'guinness-storehouse.com', 'headout': 'headout.com',
  'heavenlydesserts': 'heavenlydesserts.co.uk', 'homeslice': 'homeslicepizza.co.uk',
  'hotter': 'hotter.com', 'illy': 'illy.com', 'jameson-whiskey': 'jamesonwhiskey.com',
  'jr-east': 'jreast.co.jp', 'jumbo-supermarket': 'jumbo.com', 'kokoro': 'kokorouk.com',
  'lastminute': 'lastminute.com', 'leonidas': 'leonidas.com', 'letsdothis': 'letsdothis.com',
  'lina-stores': 'linastores.co.uk', 'livraria-lello': 'livrarialello.pt', 'loungers': 'loungers.co.uk',
  'manchester-airport': 'manchesterairport.co.uk',
  'masala-zone': 'masalazone.com', 'max-burgers': 'maxburgers.com',
  'miller-and-carter': 'millerandcarter.co.uk', 'montbell': 'montbell.com',
  'moonshot-ai': 'moonshot.ai', 'motor-fuel-group': 'motorfuelgroup.com',
  'munich-airport': 'munich-airport.com', 'narita-airport': 'narita-airport.jp',
  'nordstrom': 'nordstrom.com', 'nottingham-city-transport': 'nctx.co.uk',
  'ole-and-steen': 'oleandsteen.co.uk', 'oseyo': 'oseyo.co.uk', 'padella': 'padella.co',
  'pepes-piri-piri': 'pepes.co.uk', 'resorts-world-sentosa': 'rwsentosa.com',
  'ross-stores': 'rossstores.com', 'rossopomodoro': 'rossopomodoro.it', 'royal-collection': 'rct.uk',
  'sbb': 'sbb.ch', 'shoryu': 'shoryuramen.com', 'skansen': 'skansen.se',
  'sklavenitis': 'sklavenitis.gr', 'snowdome': 'snowdome.co.uk', 'stockholm-transport': 'sl.se',
  'supercell': 'supercell.com', 'tariq-halal': 'tariqhalalmeats.com', 'teamlab': 'teamlab.art',
  'teamsport': 'team-sport.co.uk', 'the-ivy-collection': 'ivycollection.com',
  'the-perfume-shop': 'theperfumeshop.com', 'timpson': 'timpson.co.uk',
  'tokyo-skytree': 'tokyo-skytree.jp', 'tonkotsu': 'tonkotsu.co.uk', 'trenord': 'trenord.it',
  'trysuri': 'trysuri.com', 'utilita-bowl': 'utilitabowl.com',
  'vapiano': 'vapiano.com', 'vasamuseet': 'vasamuseet.se', 'veygo': 'veygo.com',
  'vivaticket': 'vivaticket.com', 'warrens-bakery': 'warrensbakery.co.uk',
  'western-digital': 'westerndigital.com', 'wildwood': 'wildwoodrestaurants.co.uk',
}

/**
 * The canonical slug for a normalised merchant, matching on leading whole
 * words. Mirror of directoryEntryFor in src/lib/finance/merchant.ts -- the two
 * must agree or a logo caches under a key the browser never asks for.
 *
 * A real row reads `LIDL GB WOOLSTON LIDL GB WOOLS GB`. The brand is at the
 * front; branch, town and country follow. Whole words only, so `bps-garage`
 * is not BP.
 */
function canonicalSlug(slug: string): string | null {
  const direct = MERCHANT_ALIASES[slug] ?? (Object.hasOwn(MERCHANT_DOMAINS, slug) ? slug : null)
  if (direct) return direct

  const words = slug.split('-').filter(Boolean)
  for (let take = words.length - 1; take > 0; take--) {
    const prefix = words.slice(0, take).join('-')
    const hit = MERCHANT_ALIASES[prefix] ?? (Object.hasOwn(MERCHANT_DOMAINS, prefix) ? prefix : null)
    if (hit) return hit
  }
  return null
}

// The only hosts this function will talk to: Brandfetch, then for a brand it
// has no icon for, Apple's App Store search and its image host, and Google's
// site-icon cache. A merchant's own site is never fetched and there are no
// redirects to walk across the open web.
const ALLOWED_HOST = /^(?:cdn\.brandfetch\.io|itunes\.apple\.com|is\d+-ssl\.mzstatic\.com|t3\.gstatic\.com)$/

/**
 * The square app-style icon, one size for every brand: 256px stays sharp in
 * the largest mark (48px) on a 3x phone. `fallback/404` because the default for
 * a brand with no icon is Brandfetch's own logo, served as a 200 -- which is
 * how EE, Shell and Vue all came to wear the same black "B". A 404 is a miss,
 * and a miss draws initials.
 */
const iconUrl = (domain: string, clientId: string): string =>
  `https://cdn.brandfetch.io/${encodeURIComponent(domain)}/w/256/h/256/fallback/404/type/icon?c=${encodeURIComponent(clientId)}`

/**
 * Brandfetch allows 200 requests per 5 minutes per IP, and edge functions
 * share an egress IP with whatever else is running. Each merchant costs one
 * there, and up to three more requests elsewhere when it misses. A run also
 * stops starting lookups after MAX_RUN_MS, short of the platform's 150 s limit.
 * Whatever is left over is reported back and picked up by the next run.
 */
const MAX_LOOKUPS_PER_RUN = 60
const MAX_RUN_MS = 100_000
const SPACING_MS = 250

/** A brand with no icon anywhere is asked about again after this long, not on every nightly run. */
const MISS_RETRY_MS = 30 * 24 * 60 * 60 * 1000

const MAX_BYTES = 256 * 1024

/**
 * Content sniffing by magic bytes, not by the Content-Type header.
 *
 * The header is the remote host's claim about its own file. This decides what
 * actually goes into a public bucket, so it reads the file.
 */
function sniffImage(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null
  const b = bytes
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  const ascii = (i: number, s: string) =>
    s.split('').every((c, k) => b[i + k] === c.charCodeAt(0))
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'image/webp'
  return null
}

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** Raised when a source rate-limits us, so the run stops instead of
 *  recording a wall of misses that are not misses. */
class RateLimited extends Error {}

/** Raised when a source could not be reached or broke, which says nothing
 *  about the brand: recorded as a miss, it would not be asked about for a month. */
class Unavailable extends Error {}

/**
 * Fetch bytes from one of the allowed hosts.
 *
 * Redirects are followed by hand, one hop at a time, because the allowlist has
 * to be re-checked on every one. `redirect: 'follow'` checks only the URL we
 * start from: a 302 from the CDN to 169.254.169.254 or 127.0.0.1 would then be
 * issued by this function, which holds the service role key, and the
 * magic-byte sniff would not stop it -- that bounds what gets *stored*, not
 * what gets *requested*, and the request is the whole of an SSRF. AGENTS.md
 * requires the host check before the request, which means before each of them.
 */
const MAX_IMAGE_REDIRECTS = 3

/** https, and an allowed host. The only URLs this function may fetch. */
const allowedUrl = (candidate: string, base?: URL): URL | null => {
  let url: URL
  try {
    url = base ? new URL(candidate, base) : new URL(candidate)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || !ALLOWED_HOST.test(url.hostname)) return null
  return url
}

/** What a call is logged as on the API status page. */
type Source = { provider: string; endpoint: string }

async function fetchBytes(rawUrl: string, usage: UsageBatcher, source: Source): Promise<Uint8Array | null> {
  let url = allowedUrl(rawUrl)
  if (!url) return null

  let res: Response
  let hops = 0
  for (;;) {
    const t0 = Date.now()
    try {
      res = await fetch(url.toString(), {
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
      })
      usage.record({
        ...source,
        statusCode: res.status,
        durationMs: Date.now() - t0,
      })
    } catch {
      usage.record({
        ...source,
        statusCode: null,
        outcome: 'error',
        durationMs: Date.now() - t0,
      })
      throw new Unavailable()
    }

    if (res.status < 300 || res.status > 399) break

    // A redirect: re-validate the target before following it, and never
    // follow more than a few -- a loop inside the allowlist is still a loop.
    await res.body?.cancel()
    if (hops >= MAX_IMAGE_REDIRECTS) return null
    const location = res.headers.get('location')
    if (!location) return null
    const next = allowedUrl(location, url)
    if (!next) return null
    url = next
    hops += 1
  }

  if (res.status === 429) {
    await res.body?.cancel()
    throw new RateLimited()
  }
  if (res.status !== 404 && !res.ok) {
    await res.body?.cancel()
    throw new Unavailable()
  }
  if (!res.ok) {
    await res.body?.cancel()
    return null
  }

  const declared = Number(res.headers.get('content-length') || '0')
  if (declared > MAX_BYTES) {
    await res.body?.cancel()
    return null
  }

  try {
    const { bytes, whole } = await readCapped(res, MAX_BYTES)
    return whole && bytes.byteLength > 0 ? bytes : null
  } catch {
    // The time limit covers the body too: a stalled one is one brand's failure, not the run's.
    throw new Unavailable()
  }
}

type Image = { bytes: Uint8Array; contentType: string }

async function fetchImage(rawUrl: string, usage: UsageBatcher, source: Source): Promise<Image | null> {
  const bytes = await fetchBytes(rawUrl, usage, source)
  if (!bytes) return null

  // Magic bytes, not their Content-Type header, and deliberately no SVG: an
  // SVG served from our own storage origin can execute script if a person
  // opens it directly, which is not a trade worth a sharper logo.
  const contentType = sniffImage(bytes)
  if (!contentType) return null
  return { bytes, contentType }
}

/** Apple allows about 20 searches a minute. */
const APP_STORE_SPACING_MS = 3000
let nextAppStoreSearch = 0

/**
 * The icon of the brand's own phone app. "vue" finds many apps; the one that
 * counts says its website is the domain stated above.
 */
async function appStoreIcon(slug: string, domain: string, usage: UsageBatcher): Promise<Image | null> {
  // Never negative: Deno wraps a large negative delay round to a wait of days.
  await sleep(Math.max(0, nextAppStoreSearch - Date.now()))
  nextAppStoreSearch = Date.now() + APP_STORE_SPACING_MS
  const bytes = await fetchBytes(
    `https://itunes.apple.com/search?term=${encodeURIComponent(slug.replace(/-/g, ' '))}&entity=software&country=gb&limit=10`,
    usage,
    { provider: 'app_store', endpoint: 'search' },
  )
  if (!bytes) return null
  let artwork: string | null
  try {
    artwork = ownAppArtwork(JSON.parse(new TextDecoder().decode(bytes))?.results, domain)
  } catch {
    return null
  }
  return artwork ? await fetchImage(artwork, usage, { provider: 'app_store', endpoint: 'icon' }) : null
}

/** Sharp enough for the size a row draws, on a phone. A 16px favicon blown up looks worse than initials. */
const MIN_SITE_ICON_PX = 96

/** The icon the brand's own website declares, from Google's cache, so the site itself is not visited. */
async function siteIcon(domain: string, usage: UsageBatcher): Promise<Image | null> {
  const image = await fetchImage(
    `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(`https://${domain}`)}&size=256`,
    usage,
    { provider: 'site_icon', endpoint: 'favicon' },
  )
  return image?.contentType === 'image/png' && pngWidth(image.bytes) >= MIN_SITE_ICON_PX ? image : null
}

/** The first source with an icon. A miss only when every source answered and none had one. */
async function findIcon(slug: string, domain: string, clientId: string, usage: UsageBatcher): Promise<Image | null> {
  const icon = await fetchImage(iconUrl(domain, clientId), usage, { provider: 'brandfetch', endpoint: 'cdn/icon' })
  if (icon) return icon
  let unanswered = false
  for (const source of [() => appStoreIcon(slug, domain, usage), () => siteIcon(domain, usage)]) {
    try {
      const found = await source()
      if (found) return found
    } catch (err) {
      if (!(err instanceof RateLimited || err instanceof Unavailable)) throw err
      unanswered = true
    }
  }
  if (unanswered) throw new Unavailable()
  return null
}

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req)

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const authHeader = req.headers.get('Authorization')
  // The nightly pg_cron run signs in with the service role key.
  const isServiceRole = isServiceRoleRequest(authHeader, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'))
  const usage = createUsageBatcher(isServiceRole ? 'cron' : 'edge')
  const startedAt = Date.now()
  let backfill: BackfillRun | null = null
  let failedRun = true
  try {
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })

    // Asks public.is_admin() through the caller's own JWT, so this function and
    // every RLS policy agree on who an administrator is.
    const denial = isServiceRole ? null : await requireAdmin(userClient)
    if (denial) {
      return new Response(JSON.stringify({ error: denial.error }), {
        status: denial.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)

    // A run can spend up to MAX_LOOKUPS_PER_RUN of Brandfetch's 200 per
    // five minutes. Two runs a window stays under it however the function is
    // called, the nightly run included.
    const { data: overLimit, error: limitError } = await supabaseAdmin.rpc('check_rate_limit', {
      p_key: 'merchant-logo-cache',
      p_limit: 2,
      p_window_seconds: 300,
    })
    if (limitError) console.error('logo cache limit check failed, allowing request:', limitError.message)
    if (overLimit === true) {
      return new Response(JSON.stringify({ error: 'Too many requests', retry_after: 300 }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': '300' },
      })
    }

    const clientId = Deno.env.get('BRANDFETCH_CLIENT_ID')
    if (!clientId) {
      console.error('BRANDFETCH_CLIENT_ID is not set; cannot resolve logos')
      return new Response(JSON.stringify({ error: 'Something went wrong' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // `refresh` asks again about every merchant recorded as a miss, instead of
    // waiting out MISS_RETRY_MS. By hand only: on a schedule every run would
    // re-walk the whole long tail.
    const body = await req.json().catch(() => ({}))
    const refresh = body?.refresh === true

    backfill = await startBackfill(supabaseAdmin, 'merchant-logo-nightly')
    if (!backfill) {
      return new Response(JSON.stringify({ error: 'Already running' }), {
        status: 409,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Which merchants the ledger actually contains. Nothing is looked up for a
    // brand nobody here has paid. Paged: one plain select stops at the Data
    // API's 1,000 rows, which left most of the ledger's merchants unseen. A
    // write landing mid-read (a sync still importing history) can fail the
    // whole top-up after the pager's retry; the caller is fire-and-forget, so
    // new merchants then wait for the next sync. Acceptable for decoration.
    const { data: rows, error: rowsError } = await selectAllPages<{ id: string; merchant: string | null }>(
      (from, to) => supabaseAdmin
        .from('finance_transactions')
        .select('id, merchant', { count: 'exact' })
        .not('merchant', 'is', null)
        .order('id')
        .range(from, to),
      (row) => row.id,
    )
    if (rowsError) {
      console.error('Failed to read merchants:', rowsError.message)
      return new Response(JSON.stringify({ error: 'Failed to read merchants' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Counted per canonical slug, so five spellings of one supermarket are one
    // merchant seen five times rather than five merchants seen once.
    const occurrences = new Map<string, number>()
    // Banks are brands the ledger holds without paying them: a card's issuer
    // rarely appears as a merchant on it. Account issuers and connected
    // providers join the merchant names so each account can wear its mark.
    // Decoration, so a failed read just leaves those to their initials.
    const [accounts, connections] = await Promise.all([
      supabaseAdmin.from('finance_bank_accounts').select('issuer'),
      supabaseAdmin.from('finance_truelayer_connection').select('provider_name'),
    ])
    const names = [
      ...(rows ?? []).map(row => row.merchant),
      ...(accounts.data ?? []).map(row => row.issuer),
      ...(connections.data ?? []).map(row => row.provider_name),
    ]
    for (const raw of names) {
      if (!raw) continue
      const alias = merchantSlug(withoutRunInNumber(raw))
      if (!alias) continue
      // Unrecognised merchants are not counted, not queried and never sent.
      // The directory is the allowlist: a person, or a one-off shop that says
      // something about its customer, is not in it.
      const slug = canonicalSlug(alias)
      if (!slug) continue
      occurrences.set(slug, (occurrences.get(slug) ?? 0) + 1)
    }

    const { data: known, error: knownError } = await supabaseAdmin
      .from('finance_merchant_logos')
      .select('slug, storage_path, source_domain, resolved_at')
    if (knownError) {
      console.error('Failed to read known merchant logos:', knownError.message)
      return new Response(JSON.stringify({ error: 'Failed to read merchant logos' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Reconcile first: anything cached under a slug the directory no longer
    // names is removed, index row and stored object together.
    //
    // So is a row whose image came from a domain other than the brand's stated
    // one. Making this part of the normal run
    // means the cache converges on whatever the table above says: purged here,
    // the slug is eligible again in this same run.
    //
    // Never a logo the owner added in Review ('owner', as in
    // src/features/finance/useMerchantLogos.ts): nothing here could fetch it back.
    const stale = (known ?? [])
      .map(row => row as { slug: string; storage_path: string | null; source_domain: string | null })
      .filter(row => row.source_domain !== 'owner' && row.source_domain !== MERCHANT_DOMAINS[row.slug])

    // An index row goes only once its object is gone. Deleting the row
    // regardless would orphan the object: nothing else records the path, so
    // no later run could find it to retry. A remove() without an error means
    // every path is gone -- storage leaves an already-missing object out of
    // its result rather than failing -- so only an error keeps rows back.
    let purged = 0
    if (stale.length > 0) {
      const paths = stale
        .map(row => row.storage_path)
        .filter((path): path is string => typeof path === 'string' && path.length > 0)
      let removeFailed = false
      if (paths.length > 0) {
        const { error: removeError } = await supabaseAdmin.storage
          .from('merchant-logos')
          .remove(paths)
        if (removeError) {
          console.warn('Could not remove stale logos:', removeError.message)
          removeFailed = true
        }
      }

      const clearable = stale
        .filter(row => !removeFailed || !row.storage_path)
        .map(row => row.slug)
      if (clearable.length < stale.length) {
        console.warn(`Kept ${stale.length - clearable.length} stale logo rows whose objects were not removed`)
      }
      if (clearable.length > 0) {
        const { error: deleteError } = await supabaseAdmin
          .from('finance_merchant_logos')
          .delete()
          .in('slug', clearable)
          // One the owner saved since the read above stays.
          .or('source_domain.is.null,source_domain.neq.owner')
        if (deleteError) {
          console.warn('Could not clear stale logo rows:', deleteError.message)
        } else {
          purged = clearable.length
        }
      }
    }

    const staleSlugs = new Set(stale.map(row => row.slug))
    const skip = new Set<string>()
    for (const row of known ?? []) {
      const r = row as { slug: string; storage_path: string | null; resolved_at: string }
      if (staleSlugs.has(r.slug)) continue
      const due = refresh || Date.now() - Date.parse(r.resolved_at) > MISS_RETRY_MS
      if (r.storage_path || !due) skip.add(r.slug)
    }

    const eligible = [...occurrences.entries()]
      .filter(([slug]) => !skip.has(slug))
      // Most-seen first, so a capped run spends its budget where the logo will
      // be looked at most.
      .sort((a, b) => b[1] - a[1])
      .map(([slug]) => slug)

    const todo = eligible.slice(0, MAX_LOOKUPS_PER_RUN)

    let cached = 0
    let missed = 0
    let rateLimited = false
    let attempted = 0
    let failed = 0

    for (const [index, slug] of todo.entries()) {
      await backfill.progress({ total: todo.length, done: attempted, filled: cached, failed })
      if (Date.now() - startedAt > MAX_RUN_MS) break
      if (index > 0) await sleep(SPACING_MS)

      const domain = MERCHANT_DOMAINS[slug]
      let image: Image | null = null

      try {
        attempted++
        image = await findIcon(slug, domain, clientId, usage)
      } catch (err) {
        failed++
        if (err instanceof RateLimited) {
          // Stop cleanly. Nothing is recorded for this merchant, so the next
          // run retries it rather than treating a throttle as "no such brand".
          rateLimited = true
          break
        }
        if (err instanceof Unavailable) continue
        throw err
      }

      if (!image) {
        // A recorded miss, so the next run does not ask about this one again.
        // Written only where no file is recorded: an overlapping run may just
        // have stored one, and nulling its path would orphan that object.
        const miss = {
          storage_path: null,
          source_domain: domain,
          resolved_at: new Date().toISOString(),
        }
        const { data: marked, error: markError } = await supabaseAdmin
          .from('finance_merchant_logos')
          .update(miss)
          .eq('slug', slug)
          .is('storage_path', null)
          .select('slug')
        if (markError) {
          failed++
          continue
        }
        if (!marked?.length) {
          const { error } = await supabaseAdmin
            .from('finance_merchant_logos')
            .upsert({ slug, ...miss }, { onConflict: 'slug', ignoreDuplicates: true })
          if (error) failed++
        }
        missed++
        continue
      }

      // A random object name, never the slug. The bucket is public so the
      // images load by URL, and a brand-named key let anyone confirm a guess
      // ("aldi.webp" exists, so the owner shops there). The admin-only index
      // is now the only place that maps a brand to its file.
      const storagePath = `${crypto.randomUUID()}.${EXTENSIONS[image.contentType]}`
      const { error: uploadError } = await supabaseAdmin.storage
        .from('merchant-logos')
        .upload(storagePath, image.bytes, {
          contentType: image.contentType,
          upsert: false,
          cacheControl: '604800',
        })

      if (uploadError) {
        failed++
        missed++
        continue
      }

      // A manual edit can claim the row during the lookup. Remove an upload
      // that no row records, or its random file name becomes an orphan.
      const recorded = {
        storage_path: storagePath,
        source_domain: domain,
        resolved_at: new Date().toISOString(),
      }
      const { data: filled, error: updateError } = await supabaseAdmin
        .from('finance_merchant_logos')
        .update(recorded)
        .eq('slug', slug)
        .is('storage_path', null)
        .select('slug')
      let claimed = !updateError && (filled?.length ?? 0) > 0
      let lostRace = false
      if (!updateError && !claimed) {
        // No empty row to fill: insert, unless a row was written meanwhile.
        const { data: inserted, error: insertError } = await supabaseAdmin
          .from('finance_merchant_logos')
          .upsert({ slug, ...recorded }, { onConflict: 'slug', ignoreDuplicates: true })
          .select('slug')
        if (!insertError) {
          claimed = (inserted?.length ?? 0) > 0
          lostRace = !claimed
        }
      }
      if (!claimed && !lostRace) {
        // A write failed, or its answer was lost. Read back before removing
        // anything, so a write that did commit keeps its file.
        const { data: current } = await supabaseAdmin
          .from('finance_merchant_logos')
          .select('storage_path')
          .eq('slug', slug)
          .maybeSingle()
        claimed = current?.storage_path === storagePath
      }
      if (!claimed) {
        if (!lostRace) failed++
        const { error: removeError } = await supabaseAdmin.storage.from('merchant-logos').remove([storagePath])
        if (removeError) console.warn('Could not remove an unrecorded logo upload:', removeError.message)
        missed++
        continue
      }
      cached++
    }

    await backfill.progress({ total: todo.length, done: attempted, filled: cached, failed })
    failedRun = false
    return new Response(JSON.stringify({
      success: true,
      merchants_seen: occurrences.size,
      eligible: eligible.length,
      purged,
      attempted: cached + missed,
      cached,
      missed,
      rate_limited: rateLimited,
      remaining: eligible.length - cached - missed,
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (_error) {
    // Generic on the wire, detail in the function logs.
    return new Response(JSON.stringify({ error: 'Something went wrong' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } finally {
    await Promise.all([backfill?.finish(failedRun), usage.flush()])
  }
})
