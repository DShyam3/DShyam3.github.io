/**
 * Known merchants: the aliases a bank might use, and the brand's own spelling.
 *
 * Two jobs, both cheap. It fixes the label -- `SAINSBURYS S/MKT` is
 * Sainsbury's, and a person should read the second one -- and it collapses
 * aliases onto one canonical slug, so every spelling of Amazon shares a
 * bundled mark and a cache entry.
 *
 * Route B of the logo work reads the canonical slug and nothing else: drop
 * `src/assets/merchant-logos/<slug>.svg` in and that merchant has a mark, with
 * no code change. A row with no file still earns its place for its label.
 *
 * Keys are `merchantSlug()` output: lowercase, hyphenated, digits stripped.
 * Deliberately UK-weighted, because the ledger is.
 */

export interface MerchantDirectoryEntry {
  /** Canonical slug. Aliases point at the same one; the mark is named for it. */
  slug: string;
  /** The brand's own spelling, for the row label. */
  label: string;
}

/** `[canonicalSlug, label, ...aliasSlugs]`, expanded below. */
const ROWS: [string, string, ...string[]][] = [
  ['tesco', 'Tesco', 'tesco-stores', 'tesco-express', 'tesco-metro', 'tesco-superstore'],
  ['sainsburys', "Sainsbury's", 'sainsbury-s', 'sainsburys-s-mkt', 'sainsburys-local', 'j-sainsbury', 'j-sainsbury-plc', 'j-sainsburys'],
  ['asda', 'Asda', 'asda-stores', 'asda-superstore'],
  ['morrisons', 'Morrisons', 'wm-morrisons', 'morrisons-daily', 'wm-morrison', 'w-m-morrison', 'w-m-morrisons'],
  ['aldi', 'Aldi', 'aldi-stores'],
  ['lidl', 'Lidl', 'lidl-gb'],
  ['waitrose', 'Waitrose', 'waitrose-partners'],
  ['co-op', 'Co-op', 'co-op-group', 'coop', 'the-co-operative', 'co-op-food'],
  ['marks-and-spencer', 'Marks & Spencer', 'm-s', 'marks-spencer', 'm-s-simply-food'],
  ['iceland', 'Iceland', 'iceland-foods'],

  ['amazon', 'Amazon', 'amazon-co-uk', 'amznmktplace', 'amazon-mktplace', 'amazon-marketplace', 'amzn-mktp'],
  ['ebay', 'eBay'],
  ['argos', 'Argos'],
  ['whsmith', 'WHSmith', 'w-h-smith', 'wh-smith', 'whsmiths'],
  ['john-lewis', 'John Lewis', 'johnlewis'],
  ['ikea', 'IKEA'],
  ['boots', 'Boots', 'boots-uk'],
  ['screwfix', 'Screwfix'],
  ['b-q', 'B&Q', 'b-and-q'],
  ['currys', 'Currys', 'currys-pc-world'],
  ['zara', 'Zara'],
  ['h-m', 'H&M', 'h-and-m', 'hennes-mauritz'],
  ['uniqlo', 'Uniqlo'],
  ['apple', 'Apple', 'apple-store', 'apple-bill'],

  ['deliveroo', 'Deliveroo'],
  ['just-eat', 'Just Eat', 'justeat'],
  ['uber-eats', 'Uber Eats', 'ubereats'],
  ['uber', 'Uber', 'uber-trip', 'uber-bv', 'ubr'],
  ['bolt', 'Bolt', 'bolt-eu'],
  ['mcdonalds', "McDonald's", 'mcdonald-s', 'mc-donalds'],
  ['greggs', 'Greggs'],
  ['pret-a-manger', 'Pret A Manger', 'pret'],
  ['costa', 'Costa Coffee', 'costa-coffee'],
  ['starbucks', 'Starbucks', 'starbucks-coffee'],
  ['nandos', "Nando's", 'nando-s'],
  ['wagamama', 'Wagamama'],
  ['subway', 'Subway'],
  ['kfc', 'KFC'],
  ['burger-king', 'Burger King', 'burgerking'],
  ['dominos', "Domino's", 'domino-s', 'dominos-pizza'],

  ['tfl', 'Transport for London', 'tfl-travel', 'tfl-travel-ch', 'transport-for-london'],
  ['trainline', 'Trainline', 'thetrainline'],
  ['national-rail', 'National Rail'],
  ['lner', 'LNER'],
  ['gwr', 'Great Western Railway', 'great-western-railway'],
  ['shell', 'Shell'],
  ['bp', 'BP'],
  ['esso', 'Esso'],
  ['ryanair', 'Ryanair'],
  ['easyjet', 'easyJet'],
  ['british-airways', 'British Airways', 'britishairways'],

  ['netflix', 'Netflix', 'netflix-com'],
  ['spotify', 'Spotify', 'spotify-uk'],
  ['disney-plus', 'Disney+', 'disneyplus', 'disney'],
  ['youtube', 'YouTube', 'google-youtube', 'youtube-premium'],
  ['steam', 'Steam', 'steam-games', 'steamgames', 'valve'],
  ['playstation', 'PlayStation', 'playstation-network', 'sony-playstation'],
  ['nintendo', 'Nintendo'],
  ['audible', 'Audible'],

  ['vodafone', 'Vodafone'],
  ['ee', 'EE', 'ee-limited'],
  ['o2', 'O2', 'o2-uk', 'telefonica-o2'],
  ['three', 'Three', 'h3g-uk'],
  ['bt', 'BT', 'bt-group'],
  ['sky', 'Sky', 'sky-uk', 'sky-digital'],
  ['virgin-media', 'Virgin Media', 'virginmedia'],
  ['octopus-energy', 'Octopus Energy', 'octopus'],
  ['british-gas', 'British Gas', 'britishgas'],
  ['thames-water', 'Thames Water'],
  ['tv-licensing', 'TV Licensing', 'tv-licence'],

  ['puregym', 'PureGym', 'pure-gym'],
  ['thegym', 'The Gym Group', 'the-gym-group'],
  ['american-express', 'American Express', 'amex', 'americanexpress'],
  ['nhs', 'NHS', 'nhs-prescription'],
  ['royal-mail', 'Royal Mail', 'royalmail'],

  // Chains and services from the owner's own ledger, 2026-11. Public brand
  // names only: a person, or a one-off shop, never goes in this list.
  ['costco', 'Costco', 'costco-wholesale'],
  ['londis', 'Londis'],
  ['budgens', 'Budgens'],
  ['b-m', 'B&M', 'b-and-m'],
  ['home-bargains', 'Home Bargains'],
  ['wilko', 'Wilko', 'wilko-retail'],
  ['primark', 'Primark'],
  ['tk-maxx', 'TK Maxx', 't-k-maxx', 'tkmaxx'],
  ['sports-direct', 'Sports Direct', 'sportsdirect'],
  ['charles-tyrwhitt', 'Charles Tyrwhitt'],
  // `LLOYDS NO.1` is a Wetherspoon bar. Listed here so the longer match wins
  // and the bar does not wear the bank's logo.
  ['wetherspoon', 'Wetherspoon', 'j-d-wetherspoon', 'jd-wetherspoon', 'jd-wetherspoons', 'wetherspoons', 'lloyds-no'],
  ['popworld', 'Popworld'],
  ['revolution-bars', 'Revolution', 'revolution-bar'],
  ['papa-johns', "Papa John's", 'papajohns', 'papajohn-s'],
  ['cineworld', 'Cineworld'],
  ['vue', 'Vue', 'vue-cinemas', 'myvue'],
  ['hostelworld', 'Hostelworld'],
  ['holiday-extras', 'Holiday Extras', 'holidayextras'],
  ['lloyds', 'Lloyds', 'lloyds-bank', 'club-lloyds'],
  ['barclaycard', 'Barclaycard'],
  // `TRADING 212` loses its digits to the normaliser, so the bank's spelling
  // arrives as `trading-uk`.
  ['trading212', 'Trading 212', 'trading-uk'],
  // Banks the owner holds accounts with, so account cards and connections can
  // wear their mark (BankLogo). A card repayment reads `SANTANDERCARDS ...`.
  ['hsbc', 'HSBC'],
  ['santander', 'Santander', 'santandercards'],
  ['revolut', 'Revolut'],
  ['kraken', 'Kraken'],
  ['monzo', 'Monzo'],
  ['chase', 'Chase'],
  ['vanguard', 'Vanguard'],
  ['sei', 'SEI Master Trust', 'sei-master-trust'],
  ['freetrade', 'Freetrade'],
  ['airbus', 'Airbus'],
  ['capgemini', 'Capgemini'],
  ['mytutor', 'MyTutor', 'mytutorweb'],
  ['hmrc', 'HMRC', 'hmrc-self-assessment', 'hmrc-paye', 'hmrc-vat', 'hmrc-gov-uk'],
];

/**
 * Brands known for their logo alone (`brandOf`). Never in the list above: its
 * slug groups payments, so `OPENAI *CHATGPT` and `OPENAI API` sharing one would
 * read as a single merchant and drop out of the subscriptions total.
 * Public brand names only, as above.
 */
const LOGO_ROWS: typeof ROWS = [
  // More spellings of brands above, kept here for the same reason.
  ['sainsburys', "Sainsbury's", 'sainsburyss-mkts'],
  ['b-q', 'B&Q', 'bq-warehouse'],
  ['trading212', 'Trading 212', 'trading-twoonetwo'],
  ['barclaycard', 'Barclaycard', 'b-card'],
  ['taco-bell', 'Taco Bell'],
  ['pizza-hut', 'Pizza Hut'],
  ['franco-manca', 'Franco Manca'],
  ['turtle-bay', 'Turtle Bay'],
  ['walkabout', 'Walkabout'],
  ['o-neills', "O'Neill's"],
  ['specsavers', 'Specsavers'],
  ['denplan', 'Denplan'],
  ['everyone-active', 'Everyone Active'],
  ['asos', 'ASOS'],
  ['adidas', 'adidas'],
  ['vinted', 'Vinted'],
  ['decathlon', 'Decathlon'],
  ['go-outdoors', 'GO Outdoors'],
  ['homebase', 'Homebase'],
  ['card-factory', 'Card Factory'],
  ['world-duty-free', 'World Duty Free'],
  ['ticketmaster', 'Ticketmaster', 'tm-ticketmasteruk', 'ticketmastr'],
  ['fixr', 'FIXR'],
  ['wizz-air', 'Wizz Air'],
  ['booking', 'Booking.com', 'booking-com'],
  ['stagecoach', 'Stagecoach'],
  ['lothian-buses', 'Lothian Buses'],
  ['ringgo', 'RingGo'],
  ['apcoa', 'APCOA'],
  ['lebara', 'Lebara'],
  ['openai', 'OpenAI', 'chatgpt'],
  ['anthropic', 'Anthropic'],
  ['cursor', 'Cursor'],
  ['google', 'Google'],
  ['cloudflare', 'Cloudflare'],
];

const expand = (rows: typeof ROWS): Record<string, MerchantDirectoryEntry> =>
  Object.fromEntries(
    rows.flatMap(([slug, label, ...aliases]) =>
      [slug, ...aliases].map(key => [key, { slug, label }] as const),
    ),
  );

export const MERCHANT_DIRECTORY = expand(ROWS);
/** Every brand that can wear a logo. For pictures only, never for a figure. */
export const LOGO_DIRECTORY = expand([...ROWS, ...LOGO_ROWS]);
