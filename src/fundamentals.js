'use strict';
// Starter fundamentals for the swing-trade checklist, read from FY26 results coverage (year to March 2026) in December 2026.
// pat: PAT growth year on year (%), debt: 'none' | 'reducing' | 'stable' | 'rising' | null (not verified), guide: management guidance 'strong' | 'neutral' | 'weak'.
// Edit or add stocks in the Swing trades box. A missing field is skipped rather than guessed.
module.exports = {
  ANANDRATHI: { pat: 28, debt: null, guide: 'strong', note: 'FY26 PAT +28%; guides 20-25% growth' },
  SAILIFE: { pat: 105, debt: null, guide: 'neutral', note: 'FY26 PAT +105%; large FY27 capex guided' },
  SYRMA: { pat: 87, debt: null, guide: 'strong', note: 'FY26 PAT +87%; FY27 guide about 35% revenue growth' },
  NETWEB: { pat: 81, debt: 'rising', guide: 'strong', note: 'FY26 PAT +81%; guides 35-40% growth; debt and inventory rose' },
  DATAPATTNS: { pat: null, debt: 'none', guide: 'neutral', note: 'Net debt-free; Q4 revenue fell 13%' },
  ZENTEC: { pat: -31, debt: 'none', guide: 'weak', note: 'FY26 PAT -31%; order book Rs 1,336 Cr' },
  TECHNOE: { pat: 12, debt: null, guide: 'neutral', note: 'FY26 PAT +12%; Q1 FY27 PAT -16%' },
};
