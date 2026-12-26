/**
 * UK credit-bureau score bands.
 *
 * Pure; see docs/finance/PLAN.md 7.I. No colours here: those are the page's business.
 * Each list runs worst to best, and bureaus do not all use five bands.
 */

export type BureauKey = 'experian' | 'transunion' | 'equifax';

export interface BureauBand {
  name: string;
  min: number;
  max: number;
  description: string;
}

export const BUREAU_BANDS: Record<BureauKey, BureauBand[]> = {
  experian: [
    { name: 'Low', min: 0, max: 640, description: 'Borrowing may be difficult and interest rates could be high. But our tools can help get your score moving in the right direction. Every small increase helps, and things should improve as you get closer to a Fair score.' },
    { name: 'Fair', min: 641, max: 860, description: 'You might get limited credit options, higher interest rates, and lower borrowing limits. But our tools can help improve your score. And as it grows, so will your choices.' },
    { name: 'Good', min: 861, max: 1000, description: 'You should see a wide range of credit cards, loans and mortgages (but you might have to pay a bit more interest).' },
    { name: 'Very Good', min: 1001, max: 1120, description: 'You should get most credit cards, loans and mortgages (but you might not get the very best deals).' },
    { name: 'Excellent', min: 1121, max: 1250, description: 'You should get the best credit cards, loans and mortgages (but there are no guarantees).' },
  ],
  transunion: [
    { name: 'Needs Work', min: 0, max: 565, description: 'Your credit history needs work. You may struggle to get credit, and if you do, interest rates will likely be high.' },
    { name: 'Fair', min: 566, max: 603, description: 'You have a fair credit history. You may find it harder to get credit or might have to pay higher interest rates.' },
    { name: 'Good', min: 604, max: 627, description: 'You have a good credit history and should be approved for most credit offers, though you may not get the lowest rates.' },
    { name: 'Excellent', min: 628, max: 710, description: 'You have a great credit history and are highly likely to be approved for credit and get the best interest rates.' },
  ],
  equifax: [
    { name: 'Start Climbing', min: 0, max: 409, description: 'Your score is low. You might find it difficult to get credit, or have to pay very high interest rates.' },
    { name: 'Moving On Up', min: 410, max: 519, description: "You're starting to build your score. Credit options may be limited and rates could be higher." },
    { name: 'On Good Ground', min: 520, max: 604, description: 'Your score is okay. You might get accepted for credit, but interest rates might be higher.' },
    { name: 'Looking Bright', min: 605, max: 724, description: "You're in a good position. You should be accepted for most credit, with decent interest rates." },
    { name: 'Soaring High', min: 725, max: 1000, description: "Lenders will see you as a very low risk. You're likely to get the best deals on loans, credit cards, and mortgages." },
  ],
};

/** The band a raw score falls in, or null if it is outside every band. */
export const getBandForScore = (bureau: BureauKey, score: number): BureauBand | null =>
  BUREAU_BANDS[bureau].find(band => score >= band.min && score <= band.max) ?? null;
