import { describe, expect, it } from 'vitest';
import {
  bankWording,
  cleanPayeeName,
  canonicalMerchantName,
  merchantInitials,
  merchantSlug,
  normaliseMerchant,
  resolveMerchant,
} from './merchant';
import { shopLabelOf, shopSlugOf } from './merchant-category';

describe('normaliseMerchant', () => {
  it('drops store and till numbers, so branches share a key', () => {
    expect(normaliseMerchant('TESCO STORES 2891')).toBe('tesco stores');
    expect(normaliseMerchant('Tesco Stores')).toBe('tesco stores');
  });

  it('drops a payment-processor prefix', () => {
    expect(normaliseMerchant('PAYPAL *SPOTIFY')).toBe('spotify');
    expect(normaliseMerchant('SumUp *THE COFFEE HUT')).toBe('the coffee hut');
  });

  it('keeps a domain’s first label and drops the suffix', () => {
    expect(normaliseMerchant('Booking.com')).toBe('booking');
    expect(normaliseMerchant('APPLE.COM/BILL')).toBe('apple bill');
  });

  it('keeps digits that are part of a name', () => {
    expect(normaliseMerchant('O2 UK')).toBe('o2 uk');
  });

  it('keeps a possessive with its word', () => {
    expect(normaliseMerchant("McDonald's")).toBe('mcdonalds');
    expect(normaliseMerchant('Nando\u2019s')).toBe('nandos');
  });

  it('collapses punctuation and case', () => {
    expect(normaliseMerchant("  SAINSBURY'S   S/MKT ")).toBe('sainsburys s mkt');
  });
});

describe('accented names', () => {
  it('match without their accents and are shown with them', () => {
    expect(normaliseMerchant('Bäckerei Straße Ørsted')).toBe('backerei strasse orsted');
    expect(normaliseMerchant('Bäckerei'.normalize('NFD'))).toBe('backerei');
    expect(['KÖLNER BÄCKEREI 12', 'Müller.com', 'HeavenlyBakes®'].map(name => canonicalMerchantName(name))).toEqual(['Kölner Bäckerei', 'Müller', 'Heavenlybakes']);
  });
});

describe('cleanPayeeName', () => {
  it('takes off the codes a bank prints around a name', () => {
    const cleaned = {
      'PAYPAL *EXAMPLESHOP01234567890': 'PAYPAL *EXAMPLESHOP',
      'From PAYPAL - ABCDE12FG34567HIJK': 'From PAYPAL',
      'Amazon.co.uk*1A2BC3DE4 AMAZON.CO.UK': 'Amazon.co.uk AMAZON.CO.UK',
      'SUBWAY12345-0 EXAMPLETOWN GB': 'SUBWAY EXAMPLETOWN GB',
      'CO-OP GROUP 123456EXAMPLE ST': 'CO-OP GROUP EXAMPLE ST',
      'Example Shop, +441234567890': 'Example Shop',
      'EXAMPLE.CO.UK 0800 123 4567': 'EXAMPLE.CO.UK',
      "INT'L 0012345678 EXAMPLE SHOP": 'EXAMPLE SHOP',
      'CASH IN 10:15123456XXXXXX1234': 'CASH IN 10:15',
      'Trading TwoOneTwo 123xYzAbCd': 'Trading TwoOneTwo',
      'O2 - D12345678': 'O2',
      'Café Exämple 12345678': 'Café Exämple',
      'Trading 212 1234567': 'Trading 212',
    };
    expect(Object.keys(cleaned).map(cleanPayeeName)).toEqual(Object.values(cleaned));
    for (const name of Object.values(cleaned)) expect(cleanPayeeName(name)).toBe(name);
  });
  it('keeps what the bank sent when no code is in it, or nothing else is', () => {
    for (const name of ['12345678', 'BOOTS 1234 EXAMPLETOWN', 'Example109, Exampletown', 'Trading212UK', '888example', '100Example', 'GB 0123456789', 'TO 12345678', 'TRANSFER TO 12345678', 'RENT JAN2026', 'BET365', '1001 Example', 'To Savings - ', '123456 12345678 INTERNET TRANSFER']) {
      expect(cleanPayeeName(name)).toBe(name);
    }
  });
  it('leaves the rules about transfers, people and cashback the text the bank sent', () => {
    expect(bankWording({ name: 'DOE J', merchant: 'DOE J AB1234567' })).toBe('DOE J AB1234567');
    expect(bankWording({ name: 'Rent to Jo', merchant: 'DOE J AB1234567' })).toBe('Rent to Jo');
    expect(bankWording({ name: 'Typed by hand' })).toBe('Typed by hand');
  });
  it('makes one shop of everything that wears one logo', () => {
    const spellings = ['BOOKING.COM', 'PAYPAL *BOOKING HOTEL 01234567890 GB', 'Hotel on Booking Exampletown', "INT'L 0012345678 BOOKINGCOM EXAMPLE", 'BOOKINGCOML BO PAYPAL COM GB'];
    expect(new Set(spellings.map(shopSlugOf))).toEqual(new Set(['booking']));
    expect(new Set(spellings.map(shopLabelOf))).toEqual(new Set(['Booking.com']));
    expect(shopLabelOf('PAYPAL_*EXAMPLE SLICE EXAMPLETOWN DE')).toBe('Example Slice Exampletown');
    expect(shopSlugOf('EXAMPLE QUAY GB')).toBe(shopSlugOf('Example Quay'));
    expect(shopLabelOf('STEAMGAMES.COM 1234567 Exampletown DE')).toBe('Steam');
    expect(shopLabelOf('THREE HORSESHOES')).toBe('Three Horseshoes');
    expect(shopSlugOf('THREE HORSESHOES')).not.toBe(shopSlugOf('Three'));
    expect(shopSlugOf('Kokoro Yoga')).not.toBe(shopSlugOf('Kokoro'));
  });
  it('makes one shop of payments that differ only by a code', () => {
    expect(shopSlugOf('Example Invest ABCD1234567')).toBe(shopSlugOf('Example Invest ABCD7654321'));
    expect(canonicalMerchantName('Example Invest ABCD1234567')).toBe('Example Invest');
  });
});

describe('merchantSlug', () => {
  it('hyphenates the normalised name', () => {
    expect(merchantSlug('TESCO STORES 2891')).toBe('tesco-stores');
  });
});

describe('merchantInitials', () => {
  it('gives one letter to a one-word name', () => {
    expect(merchantInitials('Tesco')).toBe('T');
  });

  it('gives two letters to a multi-word name', () => {
    expect(merchantInitials('John Lewis')).toBe('JL');
  });

  it('skips words that carry no identity', () => {
    expect(merchantInitials('Marks & Spencer')).toBe('MS');
    expect(merchantInitials('The Gym Group')).toBe('GG');
  });

  it('falls back to the raw words when everything is noise', () => {
    expect(merchantInitials('The Co Ltd')).toBe('TC');
  });

  it('answers for an empty name rather than throwing', () => {
    expect(merchantInitials('   ')).toBe('?');
  });
});

describe('resolveMerchant', () => {
  it('collapses aliases onto one slug and label', () => {
    const a = resolveMerchant('AMZNMktplace');
    const b = resolveMerchant('AMAZON.CO.UK');
    expect(a.slug).toBe('amazon');
    expect(b.slug).toBe('amazon');
    expect(a.label).toBe('Amazon');
  });

  it('prefers the brand’s own spelling for the label and initials', () => {
    const m = resolveMerchant('SAINSBURYS S/MKT');
    expect(m.label).toBe("Sainsbury's");
    expect(m.initials).toBe('S');
    expect(m.known).toBe(true);
  });

  it('still resolves a merchant nobody has catalogued', () => {
    const m = resolveMerchant('The Coffee Hut 44');
    expect(m.slug).toBe('the-coffee-hut');
    expect(m.label).toBe('The Coffee Hut 44');
    expect(m.initials).toBe('CH');
    expect(m.known).toBe(false);
  });
});

/**
 * Real rows from a Lloyds connection, where TrueLayer supplied no
 * `merchant_name` at all and the sync falls back to the description. These are
 * the shapes the normaliser actually has to survive.
 */
describe('brands that are also surnames', () => {
  it('leaves a surname and initials out of the brand', () => {
    for (const name of ['COSTA J', 'costa j a', 'CHASE M Rent', 'BOLT K']) expect(resolveMerchant(name).known, name).toBe(false);
  });

  it('keeps every other form of the brand', () => {
    expect(resolveMerchant('COSTA COFFEE 43021').slug).toBe('costa');
    expect(resolveMerchant('COSTA LEEDS GB').slug).toBe('costa');
    expect(resolveMerchant('WAITROSE A').known).toBe(true);
  });
});

describe('bank descriptions, where no merchant name was given', () => {
  it('holds two visits to one shop on the same key', () => {
    expect(merchantSlug('CANAL 54 Geneve CH')).toBe(merchantSlug('CANAL 12 Geneve CH'));
  });

  it('strips the processor from a SumUp row', () => {
    expect(normaliseMerchant('SUMUP *FONDATION DU M GENEVE CH'))
      .toBe('fondation du m geneve ch');
  });

  it('gives every description something to draw', () => {
    const rows = [
      'CLUB LLOYDS WAIVED',
      'CANAL 54 Geneve CH',
      'Auer Chocolatier SA Geneve CH',
      'Patek Philippe Museum Geneve CH',
      'SUMUP *FONDATION DU M GENEVE CH',
      'Threekids Le Bagel Art Geneve CH',
    ];
    for (const row of rows) {
      const { initials, slug } = resolveMerchant(row);
      expect(slug, row).not.toBe('');
      expect(initials, row).not.toBe('?');
      expect(initials.length, row).toBeLessThanOrEqual(2);
    }
  });
});

describe('brand at the front of a branch description', () => {
  it('finds the brand behind branch, town and country noise', () => {
    const m = resolveMerchant('LIDL GB WOOLSTON LIDL GB WOOLS GB');
    expect(m.slug).toBe('lidl');
    expect(m.label).toBe('Lidl');
    expect(m.known).toBe(true);
  });

  it('puts two branches of one chain on the same key', () => {
    const a = resolveMerchant('LIDL GB WOOLSTON LIDL GB WOOLS GB');
    const b = resolveMerchant('LIDL GB SOUTHAMPTON GB');
    expect(a.slug).toBe(b.slug);
  });

  it('matches whole words only, so a longer word is not the brand', () => {
    // `bp` is a directory row; `bps-garage` must not resolve to it.
    expect(resolveMerchant('BPS Garage Ltd').known).toBe(false);
  });

  it('leaves an unknown merchant alone', () => {
    const m = resolveMerchant('SWISS YOUTHHOSTEL Zurich CH');
    expect(m.known).toBe(false);
    expect(m.initials).toBe('SY');
  });
});

describe('ledger spellings the directory has to catch', () => {
  it.each([
    ['CO-OP GROUP 380587REGENT ST', 'co-op'],
    ['J D WETHERSPOON PLWATFORD', 'wetherspoon'],
    ['JD WETHERSPOONS PLC WATFORD,', 'wetherspoon'],
    ['CLUB LLOYDS FEE', 'lloyds'],
    ['TRADING 212 UK LIM20529439', 'trading212'],
    ['UBR* PENDING.UBER.COM LONDON GB', 'uber'],
    ['COSTCO WHOLESALE #129 STEVENAGE GB', 'costco'],
    ['T K MAXX PLYMOUTH', 'tk-maxx'],
    ['WWW.HOSTELWORLD.COM DUBLIN IE', 'hostelworld'],
    ['WWW.HOLIDAYEXTRAS.COM- HYTHE GB', 'holiday-extras'],
    ['Charles Tyrwhitt - Reg London GB', 'charles-tyrwhitt'],
    ['STEAMGAMES.COM 4259522 HAMBURG DE', 'steam'],
  ])('%s is %s', (raw, slug) => {
    const m = resolveMerchant(raw);
    expect(m.known).toBe(true);
    expect(m.slug).toBe(slug);
  });

  it('gives a Lloyds No.1 bar the pub chain, not the bank', () => {
    expect(resolveMerchant('LLOYDS NO.1 BASINGSTOKE').slug).toBe('wetherspoon');
    expect(resolveMerchant('LLOYDS NO 1, BASINGSTOK BASINGSTOKE').slug).toBe('wetherspoon');
  });

  it('drops a leading www, so the brand is the first word', () => {
    expect(normaliseMerchant('WWW.HOSTELWORLD.COM DUBLIN IE')).toBe('hostelworld dublin ie');
  });

  it('leaves people and independent shops unmatched', () => {
    for (const raw of ['DHYAN SHYAM CHASE', 'Ohayo Tea Manchester GB', 'SHERFIELD OAKS GOLF CL SEVENOAKS GB', 'THE BANK PLYMOUTH']) {
      expect(resolveMerchant(raw).known, raw).toBe(false);
    }
  });
});

describe('bank names', () => {
  it('resolve account issuers and connection names to the bank, not a lookalike', () => {
    const cases: Array<[string, string]> = [
      ['LLOYDS', 'lloyds'], ['AMEX', 'american-express'], ['American Express', 'american-express'],
      ['HSBC', 'hsbc'], ['SANTANDER-PERSONAL', 'santander'], ['Santander Personal', 'santander'],
      ['SANTANDERCARDS LTDFIRST PAYMENT', 'santander'], ['Revolut', 'revolut'],
      ['Barclaycard', 'barclaycard'], ['Kraken', 'kraken'], ['Monzo', 'monzo'],
      ['Chase', 'chase'], ['Vanguard', 'vanguard'],
      // Whole words only: the bar is not the bank.
      ['REVOLUTION BAR', 'revolution-bars'],
    ];
    for (const [raw, slug] of cases) expect(resolveMerchant(raw).slug, raw).toBe(slug);
  });
});
