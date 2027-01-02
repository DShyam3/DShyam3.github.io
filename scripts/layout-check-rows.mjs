/**
 * Invented rows for `layout-check.mjs`. Nothing here is a real person, place, payment or trip.
 * Collections are made from the column types, so a new table has rows without being listed here;
 * a table is only written out where its values have to mean something.
 */
import { readFileSync } from 'node:fs';

export const USER = '00000000-0000-4000-8000-0000000000aa';
const PROFILE = '00000000-0000-4000-8000-000000000001';
const NOW = new Date();
let made = 1000;
const uuid = () => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`;
const day = (ago = 0) => new Date(NOW.getTime() - ago * 864e5).toISOString().slice(0, 10);
const LONG = 'With A Rather Long Name That Has To Wrap On A Phone';
const stamp = () => ({ created_at: NOW.toISOString(), updated_at: NOW.toISOString() });
const times = (count, make) => Array.from({ length: count }, (_, i) => make(i));

const types = readFileSync(new URL('../src/integrations/supabase/types.ts', import.meta.url), 'utf8');
/** Rows for any table, from its columns alone. */
export function plainRows(table, count = 7) {
  const columns = types.match(new RegExp(`\\n      ${table}: \\{\\n        Row: \\{\\n([\\s\\S]*?)\\n        \\}`))?.[1];
  if (!columns) return [];
  return times(count, i => Object.fromEntries(columns.split('\n').map(line => {
    const [, key, type] = line.match(/^\s*(\w+): (.*)$/) ?? [];
    if (!key) return ['', null];
    if (key === 'id') return [key, type === 'number' ? i + 1 : uuid()];
    if (/(_at|_on|date|day)$/.test(key) && type.includes('string')) return [key, key.endsWith('_at') ? new Date(NOW.getTime() - i * 864e5).toISOString() : day(i)];
    if (/(url|image|link|icon|cover|poster|backdrop)/.test(key)) return [key, type.includes('null') ? null : 'https://example.com/'];
    if (type.includes('[]')) return [key, ['Example', 'Sample']];
    if (type.includes('number')) return [key, 12 + i];
    if (type.includes('boolean')) return [key, i % 2 === 0];
    if (type.includes('string')) return [key, i % 3 ? `Example ${key.replace(/_/g, ' ')} ${i}` : `Example ${LONG} ${i}`];
    return [key, type.includes('null') ? null : []];
  }).filter(([key]) => key)));
}

const title = i => i % 3 ? `Example Title ${i}` : `Example Title ${i} ${LONG}`;
const film = i => ({ ...plainRows('movies', 1)[0], id: 100 + i, title: title(i), genre: 'Drama', genre_ids: [18], platform: 'Netflix', platforms: ['Netflix'], watch_links: {}, original_language: 'en', origin_country: ['GB'], release_date: day(i * 40), release_year: NOW.getFullYear() - i, runtime: 110, library_state: 'active', watched: i % 2 === 0, watched_at: i % 2 ? null : new Date(NOW.getTime() - i * 864e5).toISOString(), franchise: i < 6 ? 'Example Saga' : null, additional_franchises: [], tmdb_id: null, collection_id: null, collection_name: null, imdb_rating: 7.8, cinema_facts: null, pinned: false,
  // The last is still to come, so Today has a countdown to draw.
  ...(i === 11 && { release_date: day(-20), tmdb_id: 30, pinned: true }) });
const show = i => {
  const seasons = [1, 2, 6, 15][i % 4];
  const row = { ...plainRows('tv_shows', 1)[0], id: i + 1, title: title(i), genre: 'Drama', genre_ids: [18], platform: 'Netflix', platforms: ['Netflix'], watch_links: {}, original_language: 'en', origin_country: ['GB'], release_date: day(900), library_state: 'watching', status: 'Ended', franchise: null, additional_franchises: [], tmdb_id: null, creators: ['Ann Example'], top_cast: ['Alexandra Examplehaugh', 'Cy Example'], cinema_facts: null, imdb_rating: 8.1, pinned: false };
  // A later season TMDB lists as a show of its own.
  if (i === 1) Object.assign(row, { tmdb_id: 10, joined_shows: [{ tmdb_id: 20, title: `Example Title ${LONG} (2026)`, first_season: 2 }] });
  row.tv_show_seasons = times(seasons, s => ({ id: i * 100 + s + 1, tv_show_id: row.id, season_number: s + 1, release_date: day(800 - s * 30), watched: s === 0, overview: null, created_at: NOW.toISOString(), tv_show_episodes: times(10, e => ({ id: i * 10000 + s * 100 + e + 1, episode_number: e + 1, title: `Chapter ${e + 1}`, overview: null, watched: s === 0 || i % 2 === 0, watched_at: s === 0 ? new Date(NOW.getTime() - (e + i) * 864e5).toISOString() : null, runtime: 45, release_date: day(s === seasons - 1 ? -e : 800), imdb_rating: 7 + (e * 7 + s * 3) % 23 / 10, tmdb_rating: 8 })) }));
  return row;
};
const shows = times(8, show);
const episodes = shows.flatMap(row => row.tv_show_seasons.flatMap(({ tv_show_episodes, ...season }) =>
  tv_show_episodes.map(episode => ({ ...episode, season_id: season.id, tv_show_seasons: { ...season, tv_shows: row } }))));

// Five of one film, so the title folds them; one season and one whole series of a show.
const rewatches = [...[20, 200, 400, 600, 800].map(ago => ({ movie_id: 100, ago })), { tv_show_id: 1, season_number: 1, ago: 3 }, { tv_show_id: 1, season_number: null, ago: 300 }]
  .map(({ movie_id = null, tv_show_id = null, season_number = null, ago }, i) => ({ id: i + 1, movie_id, tv_show_id, season_number, watched_on: day(ago), created_at: NOW.toISOString(),
    movies: movie_id ? { title: title(0), poster: null, runtime: 110 } : null, tv_shows: tv_show_id ? { title: title(0), poster: null } : null }));

const money = () => ({ id: uuid(), ...stamp(), is_default: false, profile_id: PROFILE, emoji: null });
const account = (name, type, balance) => ({ ...money(), name, type, balance, issuer: 'Example Bank', color: null, credit_limit: type === 'credit' ? 3000 : null, interest_rate: type === 'savings' ? 4.1 : null, annual_fee: 0, account_number_last4: '1234', sort_code: null, closed_on: null, opened_on: '2020-01-01', use_case: null });
const accounts = [account('Everyday Current', 'checking', 1234.5), account('Rainy Day Savings', 'savings', 8200), account('Travel Card', 'credit', -412.33), { ...account('Stocks ISA', 'investment', 15400), issuer: 'Trading 212' }];
const filed = { ...account('Old Card', 'credit', -20), issuer: 'Sample Card Company' };
accounts.push(filed);
const categories = [['Housing', 'needs', 1100], ['Groceries', 'needs', 350], ['Eating out', 'wants', 200], ['Transport', 'needs', 160], [`Hobbies ${LONG}`, 'wants', 250], ['Savings', 'savings', 500]].map(([name, group_type, budgeted]) => ({ ...money(), name, group_type, budgeted, budget_history: [], is_template: false }));
const items = categories.flatMap(c => [1, 2].map(n => ({ ...money(), name: `${c.name} ${n}`, category_id: c.id, budgeted: c.budgeted / 2, spent: c.budgeted / 4, every_weeks: n === 2 ? 4 : null, is_template: false, linked_account_id: null, provider: null })));
// Money out is positive, as in the app.
const payment = (name, category, amount, date, i) => ({ ...money(), name: name.toUpperCase(), merchant: name, provider_category: null, provider_transaction_id: null, category, amount, date, is_reviewed: i % 4 !== 0, account_id: accounts[i % 3].id, bank_account_id: accounts[i % 3].id, goal_id: null, notes: null, tags: [], is_recurring: false });
const shops = ['Example Grocer', 'Sample Coffee House', 'Placeholder Rail', `Demo Shop ${LONG}`, 'Mock Books'];
// Names a bank would write, so Income's People page has people: one meal to match, one part paid back, and money both ways.
const friends = [['Sample Bistro', 'Eating out', 90, 12], ['From Alex Example - Dinner', 'Transfers', -30, 10], ['From Sam Placeholder - Dinner', 'Transfers', -30, 9], ['To Alex Example - Tickets', 'Transfers', 45.5, 40], ['From Maximiliana Featherstonehaugh-Exampleton', 'Transfers', -1250, 70], ['To Jo Mockton', 'Transfers', 18, 25],
  ['Mock Brasserie', 'Eating out', 120, 31], ['From Alex Example - Brunch', 'Transfers', -40, 19]]
  .map(([name, category, amount, ago], i) => payment(name, category, amount, day(ago), i * 3));
// Each part of the Subscriptions page: a price going up, two batches of tickets, storage nearly full, one job done twice, and one saved nowhere.
const subscriptions = [
  ['Example Cloud', 8.99, 'monthly', { id: 'icloud', next: { amount: 1234.5, from: day(-60) }, readings: [{ on: day(90), gb: 1550 }, { on: day(2), gb: 1930 }], extra: [`Perk ${LONG}`] }],
  ['Google AI Pro', 18.99, 'monthly', { id: 'google-ai-pro' }], ['Example Assistant', 20, 'monthly', { id: 'chatgpt' }], ['YouTube Premium', 12.99, 'monthly', null],
  ['Example Bank Account', 5, 'monthly', { id: 'club-lloyds', pick: 'vue', tickets: [{ left: 1, of: 6, until: day(-40) }, { left: 6, of: 6, until: day(-400) }] }], ['Disney+', 99.9, 'annually', null],
  // One company with several, which are listed under it, one by a long name.
  ['Apple Music', 10.99, 'monthly', null], [`Apple - Example ${LONG}`, 1234.5, 'monthly', null], ['Apple - Example Stream', 90, 'annually', null], ['Apple Arcade', 60, 'annually', null],
].map(([name, amount, frequency, plan]) => ({ ...money(), name, amount, frequency, plan, due_date: 9, due_month: 4, category: 'Subscriptions', detection_key: null, is_paid: false, last_paid_date: null, linked_account_id: accounts[0].id, linked_budget_item_id: null, paid_for_due_date: null, pays_account_id: null, provider: null, status: 'active', tag: null }));
const hiding = [...times(5, i => payment('Example Dental Plan', 'Health', 14.2, day(i * 30 + 2), i * 3)), payment('Cashback Reward', 'Income', -12.34, day(3), 0),
  // A phone network that took over from another, and three that ended: one known, one a brand, one an app store's.
  payment('Lebara', 'Utilities', 4.1, day(20), 0), ...times(5, i => payment('O2 - D11111111', 'Utilities', 13.3, day(i * 30 + 38), 0)),
  ...times(7, i => payment('EE Limited', 'Utilities', 21.5, day(i * 30 + 400), 0)), ...times(6, i => payment('PureGym', 'Health', 24.5, day(i * 30 + 300), 0)), ...times(5, i => payment('Apple / iTunes', 'Entertainment', 6.49, day(i * 30 + 200), 0)),
  // One just started, one that comes yearly, and a card known only from a file that ends weeks ago.
  payment('Netflix', 'Entertainment', 7.5, day(4), 0), payment('Vehicle Tax', 'Transport', 33, day(150), 0),
  { ...payment('Mock Books', 'Hobbies', 9, day(40), 0), id: 'statement_example', account_id: filed.id, bank_account_id: filed.id },
  // Old enough for the year before to be compared with.
  payment('Mock Books', 'Hobbies', 9, day(760), 0),
  // Places gone back to, for Your regulars: one new, one dearer than before, one long, and one no longer visited.
  ...[['Greggs', 2.35, 9, 13], ['Subway', 7.49, 12, 21], ['Subway', 6.99, 5, 380], ['Costa', 4.1, 11, 400], [`Diner ${LONG}`, 1234.5, 6, 30], ['Starbucks', 4.6, 6, 50], ['McDonalds', 8.2, 7, 40], ['Pret A Manger', 6.1, 6, 60]]
    .flatMap(([name, amount, visits, from]) => times(visits, i => payment(name, 'Eating out', amount, day(from + i * 20), 0)))];
const debt = (name, type, balance, more) => ({ ...money(), name, type, balance, original_amount: balance * 1.5, interest_rate: 4.3, min_payment: 180, lender: 'Sample Finance', color: null, course_end_date: null, draws: [], final_payment: 0, notes: null, payoff_date: null, rate_periods: [], repayment_type: 'amortising', start_date: '2024-01-01', student_loan_plan: null, write_off_years: null, ...more });

const finance = {
  finance_profiles: [{ id: PROFILE, ...stamp(), birth_year: 1990, currency: 'GBP', emoji: null, is_public: false, is_self: true, name: 'Example Person', owner_user_id: USER, pension_growth_percent: 5, region: 'england-and-wales', retirement_age: 67 }],
  finance_bank_accounts: accounts,
  finance_budget_categories: categories,
  finance_budget_items: items,
  finance_transactions: [...times(150, i => payment(shops[i % 5], categories[i % 5].name, 3 + i * 37 % 90 + 0.45, day(i), i)), ...times(9, i => payment('Example Employer', 'Income', -2500, day(i * 30 + 3), 1)), ...friends, ...hiding],
  finance_transaction_netting: [{ ...money(), kind: 'reimbursement', parent_transaction_id: friends[6].id, inflow_transaction_id: friends[7].id }],
  finance_payslips: times(8, i => ({ ...money(), employer: 'Example Employer Ltd', gross: 3200, income_tax: 430, national_insurance: 180, net: 2500, notes: null, other_deductions: 0, pay_date: day(i * 30 + 3), pension_employee: 90, pension_employer: 160, period_start: null, period_end: null, storage_path: null, student_loan: 0, lines: [] })),
  finance_recurring_bills: [['Rent', 900, 1], ['Demo Stream', 10.99, 5], [`Gym ${LONG}`, 35, 18], ['Broadband', 30, 27]].map(([name, amount, due_date]) => ({ ...money(), name, amount, due_date, category: 'Housing', detection_key: null, due_month: null, frequency: 'monthly', is_paid: false, last_paid_date: null, linked_account_id: accounts[0].id, linked_budget_item_id: null, paid_for_due_date: null, pays_account_id: null, plan: null, provider: null, status: 'active', tag: null })).concat(subscriptions),
  finance_goals: [['House deposit', 20000, 8200], ['New bike', 900, 300]].map(([name, target_amount, current_amount], i) => ({ ...money(), name, target_amount, current_amount, is_emergency_fund: i === 0, monthly_contribution: 200, start_date: day(300), status: 'active', target_date: day(-500) })),
  finance_debts: [debt('Student loan', 'student', 31000, { course_end_date: '2018-06-30', repayment_type: 'income_contingent', start_date: '2015-09-01', student_loan_plan: 'plan2', write_off_years: 30 }), debt('Car loan', 'auto', 4200)],
  finance_investment_holdings: [['Example Global Fund', 120, 80, 95], ['Sample Shares', 10, 150, 210]].map(([name, shares, avg_price, current_price]) => ({ ...money(), name, shares, avg_price, current_price, account_id: accounts[3].id, category: 'ETF', cost_basis_known: true, current_price_known: true, ticker: null })),
  finance_net_worth_snapshots: times(12, i => ({ ...money(), captured_on: day(i * 30), assets: 26000 - i * 500, liabilities: 5000, net_worth: 21000 - i * 500 })),
  finance_credit_scores: [901, 890, 880].map((score, i) => ({ ...money(), bureau: 'experian', score, date: day(i * 31), storage_path: null })),
  finance_credit_bureaus: [{ ...money(), key: 'experian', label: 'Experian', max_score: 999, color: null, gradient: null }],
  finance_memberships: [{ ...money(), name: 'Example Lounge', type: 'perks', annual_fee: 99, renews_on: day(-90), status: 'active', use_case: null }],
  finance_user_holidays: [{ ...money(), start_date: day(130), end_date: day(126), count: 5, half_day: null, occasion: 'Summer', type: 'holiday' }],
  finance_settings: [{ ...money(), gross_salary: 38400, personal_allowance: 12570, bank_holidays: 8, birthday_day: null, birthday_month: null, birthday_leave_enabled: false, birthday_leave_rule: 'within_week', employer_pension_percent: 5, leave_policy: {}, package_benefits: [], pay_day_of_month: 20, payday_biweekly_anchor: null, payday_schedule: 'monthly_date', payday_weekday: null, pension_type: 'salary_sacrifice', pension_type_before: null, pension_type_since: null, isa_paid_in: 4000, isa_paid_in_on: day(5), personal_pension_percent: 3, student_loan_plan: 'plan2', tax_code: '1257L', uk_region: 'england-and-wales', weekends: 104, work_holidays: 25, working_hours_per_day: 7.5 }],
};

const own = () => ({ id: uuid(), owner_id: USER, ...stamp(), is_public: false });
const trips = [[`Example weekend ${LONG}`, 'planned', -70], ['Sample rail trip', 'completed', 200], ['Demo ski week', 'completed', 340]].map(([name, status, ago]) => ({ ...own(), title: name, status, start_date: day(ago), end_date: day(ago - 6), notes: 'Invented notes.' }));
const visits = [['lisbon', 'Lisbon', 'PT'], ['paris', 'Paris', 'FR'], ['geneva', 'Geneva', 'CH']].map(([city_key, city_name, country_code], i) => ({ ...own(), city_key, city_name, country_code, status: i ? 'confirmed' : 'planned', start_date: trips[i].start_date, end_date: trips[i].end_date, notes: '', trip_id: trips[i].id }));
const booking = (name, kind, trip, more) => ({ ...own(), title: name, kind, trip_id: trips[trip].id, status: trip ? 'completed' : 'planned', start_date: trips[trip].start_date, end_date: trips[trip].start_date, start_time: '09:15', end_time: '12:05', arrival_time_zone: null, time_zone: null, cabin: null, carrier: 'Example Travel', delay_minutes: null, dest_lat: null, dest_lon: null, destination: null, distance_km: null, duration_minutes: null, notes: '', origin: null, origin_lat: null, origin_lon: null, seat: null, service_number: null, source_key: null, source_name: null, track_points: null, vehicle_type: null, ...more });
const travel = {
  // The photo's image_url as `plainRows` makes it, so an opened photo shows the camera block.
  photo_camera_details: [{ image_url: 'https://example.com/', camera: `Acme One ${LONG}`, lens: `Acme One ${LONG} back camera 6.7mm f/1.8`, aperture: 1.8, shutter_seconds: 0.004, iso: 12800, taken_at: '2026-01-02T03:04:05' }],
  travel_trips: trips,
  travel_visits: visits,
  travel_itinerary: [
    booking('Flight to Lisbon', 'flight', 0, { origin: 'LHR', destination: 'LIS', service_number: 'XX123', seat: '12A', cabin: 'economy', origin_lat: 51.47, origin_lon: -0.45, dest_lat: 38.77, dest_lon: -9.13, distance_km: 1560, duration_minutes: 170 }),
    booking(`Example Hotel ${LONG}`, 'stay', 0),
    booking('Train to Paris', 'train', 1, { origin: 'London', destination: 'Paris', origin_lat: 51.53, origin_lon: -0.12, dest_lat: 48.88, dest_lon: 2.35, distance_km: 340, duration_minutes: 136, delay_minutes: 12 }),
    // Out and back with a night between, so Travel asks about a stay.
    booking('Flight to Paris', 'flight', 1, { trip_id: null, start_date: day(103), end_date: day(103), origin: 'LHR', destination: 'CDG' }),
    booking('Flight from Paris', 'flight', 1, { trip_id: null, start_date: day(100), end_date: day(100), origin: 'ORY', destination: 'LGW' }),
    booking('Flight to Rome', 'flight', 1, { trip_id: null, start_date: day(83), end_date: day(83), origin: 'LHR', destination: 'FCO' }),
    booking('Flight from Rome', 'flight', 1, { trip_id: null, start_date: day(80), end_date: day(80), origin: 'FCO', destination: 'LHR' }),
    booking('Flight home', 'flight', 2, { origin: 'GVA', destination: 'LHR', origin_lat: 46.23, origin_lon: 6.1, dest_lat: 51.47, dest_lon: -0.45, distance_km: 750, duration_minutes: 100 }),
  ],
  travel_memories: visits.slice(1).map((v, i) => ({ ...own(), title: `Example memory ${i}`, body: 'A few invented lines, long enough to wrap on a phone.', category: 'food', city_key: v.city_key, city_name: v.city_name, country_code: v.country_code, is_cover: false, kind: i ? 'note' : 'favourite', link_url: null, photo_path: null, sort_order: i, trip_id: v.trip_id, visit_id: v.id })),
  travel_spots: [`Example Bakery ${LONG}`, 'Demo Museum'].map((name, i) => ({ ...own(), name, category: i ? 'sight' : 'food', city: 'Lisbon', lat: 38.7 + i / 100, lon: -9.14, link_url: null, planned_date: null, trip_id: i ? null : trips[0].id, visited: false })),
  travel_packing: ['Passport', `Shoes ${LONG}`].map((label, i) => ({ ...own(), label, trip_id: trips[0].id, inventory_id: null, packed: i === 0 })),
  travel_import_declined: [],
  visited_cities: [['Lisbon', 'PT', 38.72, -9.14], ['Paris', 'FR', 48.86, 2.35], ['Geneva', 'CH', 46.2, 6.14]].map(([city_name, country_code, lat, lon], i) => ({ id: i + 1, city_name, country_code, lat, lon, dot_col: 60 + i, dot_row: 20 + i, created_at: new Date(NOW.getTime() - 40 * 864e5).toISOString() })),
  visited_countries: [['PT', 'Portugal'], ['FR', 'France'], ['CH', 'Switzerland']].map(([country_code, country_name], i) => ({ id: i + 1, country_code, country_name, flag_url: null, created_at: NOW.toISOString() })),
};

// One saved before earlier wordings were kept, one never answered, and three old enough to look at again.
const beliefs = times(6, i => ({ id: uuid(), quote: i ? `An invented belief, number ${i}.` : `An invented belief ${LONG}, and Anextremelylongwordthatdoesnotbreakanywhereatall.`, author: i % 2 ? null : 'Ann Example', why: i % 3 ? 'An invented reason, long enough to take more than one line on a phone.' : null, certainty: [null, 'exploring', 'working', 'firm'][i % 4], change_note: null, created_at: new Date(NOW.getTime() - i * 60 * 864e5).toISOString(), worded_at: i ? new Date(NOW.getTime() - i * 60 * 864e5).toISOString() : null, reviewed_at: null, is_public: i % 2 === 0, retired_at: i === 3 ? NOW.toISOString() : null }));

const PIECE = `An invented opening line, **bold** and *slanted*, with [a link](https://example.com/${'long'.repeat(20)}) and \`code\`.\n\n## A heading ${LONG}\n\n- One\n- Anextremelylongwordthatdoesnotbreakanywhereatallandgoesonandon\n\n> An invented quote ${LONG}.\n\n\`\`\`\nconst line = 'longer than any phone is wide, so that it has to scroll on its own';\n\`\`\`\n\n1. First\n2. Second`;
// The first is a draft and the second opens later, as the owner sees them.
const thoughts = plainRows('thoughts', 6).map((row, i) => ({ ...row, slug: i ? `example-piece-${i}` : 'example-piece', title: i ? `Example thought ${i}` : `Example thought ${LONG}`, category: ['essay', 'note', 'reflection'][i % 3], body: PIECE, published_on: i ? day(i * 30 - 40) : null }));
const EDC = ['Tech', 'Wardrobe'];
const inventory = plainRows('inventory_items', 9).map((row, i) => ({ ...row, category: EDC[i % 2], is_edc: true, is_wishlist: false, gone_on: null, gone_reason: null }));
const kits = ['Work bag', `Weekend flight ${LONG}`, 'Desk', 'Gym', ...times(8, i => `Example kit ${i + 1}`)].map(name => ({ id: uuid(), name, created_at: NOW.toISOString() }));
const PICTURE = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='90' height='60'><rect width='90' height='60' fill='teal'/><circle cx='45' cy='30' r='22' fill='gold'/></svg>";
const PLACES = [['IT', 'Naples'], ['IT', `Example valley ${LONG}`], ['JP', null], [null, null]];
const recipes = plainRows('recipes').map((row, i) => ({ ...row, category: 'main', style: i % 2 ? null : 'Curry', cooked_on: i % 2 ? null : ['oven', 'hob'], tags: i % 3 ? null : ['quick', LONG], place_country: PLACES[i % 4][0], place_name: PLACES[i % 4][1], image_url: i % 3 ? null : PICTURE }));
const recipeBooks = ['sage', 'sky', 'rose'].map((color, i) => ({ id: uuid(), name: `Example cookbook ${i ? i : LONG}`, color, book_id: null, created_at: NOW.toISOString() }));
// A project's own page: a long name, an unbroken word and many pictures.
const WORD = 'Anextremelylongwordthatdoesnotbreakanywhereatallwhichrunsonandonforeightyletters0';
const prose = `An invented paragraph ${LONG}, set to be read.\n\nA second one, with ${WORD}.`;
const projects = [
  ['an-invented-machine', `An invented machine ${WORD}`, 'in-progress', prose],
  ['a-bare-project', 'A bare project', 'done', null],
].map(([slug, title, status, text]) => ({ id: uuid(), slug, title, status, summary: 'An invented summary.', url: text && `https://example.com/${WORD}`, image: null, skills: text && `TypeScript, React, ${WORD}`, problem: text, approach: text, made_of: text, learned: text, ...stamp() }));
const pictures = times(30, i => ({ id: uuid(), project_id: projects[0].id, image_url: 'https://example.com/picture.png', caption: i % 3 ? `An invented caption ${i}` : `An invented caption ${WORD}`, position: i, created_at: NOW.toISOString() }));

/** Every table the check answers for. One not named here gets `plainRows`, or none under Finance and settings. */
const ROWS = {
  ...finance, ...travel, beliefs, projects, project_pictures: pictures,
  belief_revisions: beliefs.slice(0, 2).flatMap(({ id }) => times(2, i => ({ id: uuid(), belief_id: id, author: 'Ann Example', quote: `An earlier invented wording ${LONG}.`, why: 'An invented earlier reason.', certainty: 'exploring', worded_at: i ? null : NOW.toISOString(), replaced_at: NOW.toISOString(), retired_at: null, change_note: i ? null : 'An invented conversation.' }))),
  movies: times(12, film), tv_shows: shows, tv_show_episodes: episodes,
  tv_show_seasons: shows.flatMap(row => row.tv_show_seasons.map(season => ({ ...season, tv_shows: row }))),
  watchlist_rewatches: rewatches,
  watchlist_notes: [{ id: 1, movie_id: null, tv_show_id: 1, note: `An invented note ${LONG}.`, updated_at: NOW.toISOString() }],
  viewing_orders: [['order', 'Example saga', 3], ['list', `Example rewatches ${LONG} Anextremelylongwordthatdoesnotbreakanywhereatall`, 12], ['list', 'Sunday films', 1], ['list', 'Nothing yet', 0]].map(([kind, name, count], i) => ({
    id: i + 1, kind, name, description: null, tmdb_collection_id: null, created_at: NOW.toISOString(),
    // The second and third are in the library: a joined show, and the film still to come.
    entries: times(count, e => ({ id: i * 100 + e + 1, position: e + 1, media_type: e === 1 ? 'tv' : 'movie', tmdb_id: [1000, 20, 30][e] ?? 1000 + e, title: `Example Title ${e ? e : LONG}`, release_date: day(e === 2 ? -20 : e * 300), poster: null, note: e === 1 ? `An invented note ${LONG}.` : null })),
  })),
  watchlist_subscriptions: [{ platform: 'Netflix' }],
  watchlist_events: [101, 103, 105, 107, 109].map((entity_id, i) => ({ id: i + 1, entity_type: 'movie', entity_id, kind: 'platform_change', occurred_at: new Date(NOW.getTime() - (i + 1) * 864e5).toISOString(), payload: { from: null, to: 'Netflix' } })),
  inventory_items: inventory,
  inventory_kits: kits,
  inventory_kit_items: kits.flatMap(({ id }, i) => inventory.slice(0, 2 + (i % 4)).map(item => ({ kit_id: id, item_id: item.id, created_at: NOW.toISOString() }))),
  recipes, recipe_books: recipeBooks,
  recipe_book_entries: recipes.slice(0, 5).map(({ id }, i) => ({ recipe_id: id, recipe_book_id: recipeBooks[i % 2].id, created_at: NOW.toISOString() })),
  recipe_cooks: recipes.flatMap(({ id }) => times(3, i => ({ id: uuid(), recipe_id: id, made_on: day(i * 30), rating: i ? 4 : null, next_time: i < 2 ? `An invented note ${LONG}.` : null, created_at: NOW.toISOString() }))),
  inventory_uses: times(12, i => ({ item_id: inventory[0].id, used_on: day(i), created_at: NOW.toISOString() })),
  articles: plainRows('articles').map((row, i) => ({ ...row, status: ['unread', 'reading', 'finished'][i % 3], finished_on: i % 3 === 2 ? day(i) : null })),
  inventory_private: inventory.map((row, i) => ({ item_id: row.id, price: 1299.99, purchased_on: day(400), warranty_ends_on: day(i < 3 ? -20 * i : -300), bought_from: `Example shop ${LONG}`, notes: `Example note ${LONG}`, specs: i % 2 ? null : 'CPU: Example chip (£100.00)\nRAM: 64GB', description: null })),
  books: plainRows('books').map((row, i) => ({ ...row, category: i ? 'completed' : 'reading', genre: i % 2 ? 'Fiction' : 'Personal Growth & Productivity', started_on: day(i * 9 + 4 + i), finished_on: i ? day(i * 9) : null, isbn: null, page_count: 100 + i * 150, current_page: i ? null : 40, rating: i ? 4 : null, takeaway: i % 2 ? `An invented takeaway ${LONG}.` : null })),
  site_content: [
    ['experience', { title: 'Example engineer', company: 'Acme Robotics', location: 'London', start_date: 'Jan 2025', end_date: 'Present', employment_type: 'Contract', description: `Built the invented parts of a machine nobody has seen.\nTested ${LONG}.\nWrote it down.` }],
    ['experience', { title: 'Sample analyst', company: 'Apex Aerospace', location: 'Leeds', start_date: 'Mar 2023', end_date: 'Dec 2024', employment_type: 'Full-time' }],
    ['education', { degree: `Example degree in ${LONG}`, school: 'Sample University', location: 'York', start_date: 'Sep 2019', end_date: 'Jun 2022' }],
  ].map(([section, metadata], order) => ({ key: `${section}_${order}`, section, metadata: { logo_url: '', ...metadata }, content: '', order, updated_at: NOW.toISOString() })),
  thoughts,
  links: plainRows('links').map(row => ({ ...row, category: 'Websites' })),
};
/** Invented answers for the database functions a page needs to draw its rows. */
const ago = hours => new Date(Date.now() - hours * 3600e3).toISOString();
const job = (name, schedule, hours, outcome, extra = {}) => ({ job: name, schedule, active: true, started_at: ago(hours), outcome, evidence: 'record', duration_ms: 4200, items: 1234, ...extra });
const midnight = new Date().toISOString().slice(0, 10) + 'T00:00:00Z';
const monthStart = midnight.slice(0, 8) + '01T00:00:00Z';
const RPC = {
  get_api_status: [],
  get_active_rate_limits: [
    { key: 'budget:omdb', window_start: midnight, count: 900 },
    { key: 'recorded:omdb', window_start: midnight, count: 899 },
    { key: 'budget:streaming_availability', window_start: monthStart, count: 800 },
    { key: 'recorded:streaming_availability', window_start: monthStart, count: 791 },
    { key: 'provider:streaming_availability', window_start: midnight, count: 799 },
  ],
  get_episode_rating_audit: {
    groups: 12, episodes: 26, shows: 7, unavailable: 36, added: 1, recovered: 1, changed: 0, cleared: 1, rematched: 1,
    recent: [
      { show_title: LONG.replaceAll(' ', '').repeat(4), season_number: 100, episode_number: 1203, changed_at: ago(1),
        old_imdb_id: 'tt1000000', new_imdb_id: 'tt1000001', old_rating: null, new_rating: 9.2 },
      { show_title: LONG, season_number: 2, episode_number: 3, changed_at: ago(2),
        old_imdb_id: 'tt1000002', new_imdb_id: null, old_rating: 7.8, new_rating: null },
    ],
  },
  get_backfill_progress: {
    work: { books: 100, books_ready: 97, title_refresh: 135, streaming: 50, episode_ids: 40, episode_shared: 8, episode_seasons: 4 },
    runs: [
      {job: 'books-nightly-fill', started_at: ago(0.01), finished_at: null, total: 45, done: 12, filled: 9, failed: 1},
      {job: 'watchlist-cron-sync', started_at: ago(2), finished_at: ago(1.95), total: 1234567, done: 1234566, failed: 1, filled: 0},
    ],
    rows: [
      { key: 'imdb', total: 123456, filled: 123000, checked: 123456, refresh: 135, retry: null },
      { key: 'episodes', total: 423000, filled: 422900, checked: 422941, refresh: 0, retry: null },
      { key: 'streaming', total: 1600, filled: 1067, checked: 1550, refresh: 22, retry: 11 },
      { key: 'books_cover', total: 500, filled: 254, checked: 400, refresh: 12, retry: 3 },
      { key: 'books_pages', total: 0, filled: 0, checked: 0, refresh: 0, retry: 0 },
      { key: 'bank_history', total: 4, filled: 3, checked: null, retry: null, refresh: null },
      { key: 'links', total: 80, filled: 72, checked: 72, refresh: 12, retry: null },
    ],
    history: Array.from({length: 15}, (_, i) => ({
      key: 'books_cover', day: ago((14-i)*24).slice(0,10), total: 500, filled: 114+i*10, checked: 260+i*10,
    })),
  },
  get_scheduled_jobs: [
    job('news-sync', '15 * * * *', 1, 'worked'),
    job('truelayer-daily-sync', '0 5 * * *', 3, 'partly'),
    job('watchlist-daily-sync-0', '0 6 * * *', 2, 'failed'),
    job('uk-bank-holidays-quarterly-sync', '0 5 1 1,4,7,10 *', 900, 'unknown', { duration_ms: null, items: null }),
    job('an-invented-job-with-a-very-long-unbroken-name-and-no-friendly-one', '0 5 * * *', 100, 'worked'),
  ],
  get_storage_usage: [
    { kind: 'database', name: 'database', items: null, bytes: 412_000_000 },
    { kind: 'table', name: 'finance_transactions', items: 123456, bytes: 210_000_000 },
    { kind: 'table', name: 'books', items: 120, bytes: 90_000 },
    { kind: 'bucket', name: 'an-invented-bucket-with-a-long-name', items: 4321, bytes: 987_000_000 },
  ],
};
export const rpcRowsFor = name => RPC[name];

export const rowsFor = table => ROWS[table] ?? (/^(finance_|admin_|site_|sync_|rate_|image_|link_checks|uk_|weekly_|watchlist_|viewing_|favourites|api_)/.test(table) ? [] : plainRows(table));
