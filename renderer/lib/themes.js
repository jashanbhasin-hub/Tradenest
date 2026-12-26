(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.TH = factory(); })(typeof self !== 'undefined' ? self : this, function () {
'use strict';
// Themes and candidate compounders. Profit figures marked 'verified' were read from FY26 results coverage (year to March 2026) in December 2026.
// The 1-5 scores and the theme strengths are JUDGEMENTS, not facts: edit them in the window. Nothing here is a recommendation.
const TARGET = 1000; // PAT target in Rs crore
const DIMS = [['m', 'Management quality'], ['c', 'Scalability'], ['b', 'Balance sheet'], ['v', 'Earnings visibility']];
const DEFAULT_W = { m: 30, c: 25, b: 20, v: 25 };
const SRC = [
  ['Business Standard: FY27 capex plans (energy, infra, data centres)', 'https://www.business-standard.com/markets/news/india-inc-fy27-capex-plans-energy-infra-data-centres-investment-cycle-adani-group-tata-jsw-lead-126052700765_1.html'],
  ['Business Standard: 3 sectors that may drive the next capex cycle', 'https://www.business-standard.com/finance/personal-finance/india-s-next-100-lakh-cr-investment-boom-3-sectors-may-drive-capex-cycle-126092100487_1.html'],
  ['Deloitte: India compute and semiconductors, TMT predictions 2026', 'https://www.deloitte.com/in/en/about/press-room/beyond-ai-hype-india-scales-compute-and-semiconductors-tmt-predictions-2026-pr.html'],
  ['Kotak Mutual Fund annual outlook 2027', 'https://www.pninews.com/kotak-mutual-fund-annual-outlook-2027-growth-builds-fpis-return-valuations-ease/'],
  ['Invesco: 2027 investment outlook, India equities', 'https://www.invesco.com/apac/en/institutional/insights/equity/india-equities-outlook.html'],
  ['Business Standard: what is driving CDMO stocks', 'https://www.business-standard.com/markets/news/laurus-sai-life-sciences-up-3-in-weak-market-what-s-driving-cdmo-stocks-126050800503_1.html'],
];
const THEMES = [
  { id: 'ai', name: 'AI compute and data centres', strength: 5, why: 'Enterprises, government and cloud players are building AI and data-centre capacity, which pulls in servers, power, cooling and networking suppliers.', watch: 'AI server order wins, data-centre MW coming online, power-equipment order books.', risk: 'Demand can pause if AI spending slows; hardware margins are thin and orders are lumpy.' },
  { id: 'power', name: 'Power transmission, grid and energy transition', strength: 5, why: 'Rising power demand, renewable integration and grid upgrades need transmission lines, transformers, smart meters and storage over many years.', watch: 'Transmission and smart-meter tender awards, order books versus revenue, copper and steel costs.', risk: 'Execution delays, working-capital strain and falling margins on large EPC orders.' },
  { id: 'defence', name: 'Defence indigenisation and exports', strength: 4, why: 'Government policy favours Indian-made defence electronics, simulators and platforms, with export orders starting to appear.', watch: 'Order inflow versus revenue each quarter, export orders, defence budget allocation.', risk: 'Order timing is very lumpy: profits can fall sharply in a year even when the theme is intact.' },
  { id: 'electronics', name: 'Electronics manufacturing and semiconductors', strength: 4, why: 'Production-linked incentives, China+1 sourcing and domestic demand are shifting electronics assembly and components to India.', watch: 'Share of design-led (ODM) work, PCB and component backward integration, export growth.', risk: 'Low net margins (often 4-8%), heavy working capital and dependence on a few large customers.' },
  { id: 'fin', name: 'Financialisation: wealth, broking and market infrastructure', strength: 4, why: 'Rising household savings moving into equities and funds, and growing wealth pools, lift asset managers, wealth firms and registrars.', watch: 'Assets under management, net inflows, client additions, share of recurring fees.', risk: 'Revenue moves with markets; valuations tend to be high; a long bear market hurts flows.' },
  { id: 'cdmo', name: 'Pharma CDMO and China+1', strength: 4, why: 'Global pharma is adding Indian partners for drug development and manufacturing, and Indian CDMOs are expanding capacity.', watch: 'New molecule wins, capacity utilisation, capex returns, customer concentration.', risk: 'Heavy capex, a few large customers, and US and China policy shifts.' },
  { id: 'rail', name: 'Railways and wagon manufacturing', strength: 3, why: 'Sustained railway capex and freight-capacity expansion support wagon, coach and component makers.', watch: 'Railway order inflow, export orders, receivable days.', risk: 'Government-order dependence, thin margins and payment delays.' },
  { id: 'health', name: 'Healthcare services and diagnostics', strength: 3, why: 'Rising incomes and insurance cover support steady growth in hospitals, specialty care and diagnostics.', watch: 'New beds or labs, occupancy, average revenue per patient.', risk: 'Capex-heavy growth and local competition.' },
  { id: 'consumer', name: 'Premium consumption', strength: 3, why: 'Rising discretionary spending is helping jewellery, luggage and premium brands.', watch: 'Same-store growth, gold prices, new store additions.', risk: 'Cyclical demand and commodity-price swings.' },
];
// pat / prev: PAT in Rs crore for FY26 and FY25 (prev null when not verified). s: scores 1-5.
const CANDS = [
  { sym: 'ANANDRATHI', name: 'Anand Rathi Wealth', theme: 'fin', pat: 385.7, prev: 300.5, rev: 1149, s: { m: 4.5, c: 4, b: 4.5, v: 4 },
    facts: ['FY26 PAT Rs 386 Cr adjusted (Rs 396 Cr reported), up 28%; revenue Rs 1,149 Cr, up 22%', 'AUM Rs 93,037 Cr, up 21%; 13,395 client families, up 14%', '18 straight quarters of 20%+ revenue growth; five-year profit CAGR about 26%'],
    risk: 'Revenue is market-linked. It missed its Rs 1 lakh Cr AUM target and net inflow growth was only 7%. The P/E was near 74 in April 2026, so a lot of growth is already priced in.', next: 'Track relationship-manager additions, net inflows and the recurring-fee share. Already near the top of the band.' },
  { sym: 'SAILIFE', name: 'Sai Life Sciences', theme: 'cdmo', pat: 348.9, prev: 170.1, rev: 2129, s: { m: 4, c: 5, b: 3.5, v: 4 },
    facts: ['FY26 PAT Rs 349 Cr, up 105%; EBITDA margin about 30%', 'FY26 capex Rs 633 Cr; FY27 capex guided at Rs 1,100-1,300 Cr (65% CDMO, 35% CRO)', 'Q4 revenue grew only about 4% year on year'],
    risk: 'A heavy capex phase raises execution and leverage risk. A few global pharma customers and US or China policy changes can swing orders.', next: 'Check net debt trend, returns on the new blocks and whether revenue growth re-accelerates after the 4% in Q4.' },
  { sym: 'SYRMA', name: 'Syrma SGS Technology', theme: 'electronics', pat: 345.8, prev: 184.4, rev: 4819, s: { m: 3.5, c: 4, b: 3.5, v: 4 },
    facts: ['FY26 PAT Rs 346 Cr, up 87%, on revenue Rs 4,819 Cr, up 27%; ROCE 16.9%', 'Order book about Rs 6,600 Cr at March 2026; FY27 guidance of about 35% revenue growth and Rs 700 Cr EBITDA', 'Exports up 41% to over Rs 1,200 Cr; FY26 includes about Rs 38 Cr of PLI benefit'],
    risk: 'Net margin is only about 7%, so Rs 1,000 Cr of PAT needs roughly Rs 14,000 Cr of revenue at today\'s margin. Working capital and customer concentration are the swing factors.', next: 'Watch working-capital days, the design-led (ODM) share rising from 17% toward 25%, and PCB backward integration (planned FY28).' },
  { sym: 'DATAPATTNS', name: 'Data Patterns', theme: 'defence', pat: 271, prev: null, rev: 924, s: { m: 4, c: 3, b: 5, v: 2 },
    facts: ['FY26 PAT about Rs 271 Cr on revenue of Rs 924 Cr; Q4 PAT Rs 138 Cr, up 21%', 'Q4 revenue fell 13% year on year while EBITDA margin was above 50%', 'Reported as net debt-free'],
    risk: 'Revenue is lumpy and order-timing dependent. The stock fell about 11% on the Q4 revenue decline.', next: 'Check order book versus FY27 revenue guidance, capacity expansion plans and dependence on defence PSU customers.' },
  { sym: 'NETWEB', name: 'Netweb Technologies', theme: 'ai', pat: 205.8, prev: 113.8, rev: 2184, s: { m: 4, c: 5, b: 3, v: 3 },
    facts: ['FY26 PAT Rs 206 Cr, up 81%; revenue Rs 2,184 Cr, up 90%; AI systems 43% of revenue', 'Management guides 35-40% revenue growth for FY27', 'Net free cash Rs 83 Cr at March 2026, but coverage notes debt and inventory rising'],
    risk: 'PAT margin is only about 9%, government projects were about 60% of Q1 FY26 revenue, and AI server demand is cyclical. FY25 PAT is derived from the 81% growth figure.', next: 'Watch working-capital days, gross margin on AI systems and conversion of the order pipeline.' },
  { sym: 'ZENTEC', name: 'Zen Technologies', theme: 'defence', pat: 193.5, prev: 280.2, rev: 688, s: { m: 3, c: 3, b: 4.5, v: 2 },
    facts: ['FY26 PAT Rs 193 Cr, down 31% from Rs 280 Cr; Q4 PAT Rs 31.5 Cr, down 69%', 'Order book Rs 1,336 Cr at March 2026 after Rs 431 Cr of Q4 inflows; most executes in FY27', 'Revenue fell to Rs 688 Cr from about Rs 974 Cr'],
    risk: 'Profit fell sharply on order timing: a good example of why defence earnings are hard to underwrite.', next: 'Track order inflow versus revenue each quarter, anti-drone and export traction, and working capital.' },
  { sym: 'TECHNOE', name: 'Techno Electric & Engineering', theme: 'power', pat: 473.9, prev: 423, rev: 3252, s: { m: 4, c: 4, b: 4, v: 3.5 },
    facts: ['FY26 PAT Rs 474 Cr, up 12%, on revenue Rs 3,252 Cr, up 43%', 'Unexecuted order book about Rs 9,600 Cr at FY26 end, about Rs 11,000 Cr by August 2026', 'Q1 FY27 PAT fell about 16% year on year; the data-centre arm is not yet a meaningful contributor'],
    risk: 'Profit is growing slower than revenue and a large data-centre capex plan (about Rs 8,000 Cr to 2030 per a brokerage note) adds funding and execution risk. FY25 PAT is derived from the 12% growth figure.', next: 'Already above the Rs 100-400 Cr band: shown as a reference for what a mature version of the theme looks like.' },
  // Not yet verified: add the latest PAT and your own scores in the window.
  ...[['ASTRAMICRO', 'Astra Microwave Products', 'defence'], ['APOLLO', 'Apollo Micro Systems', 'defence'], ['KAYNES', 'Kaynes Technology', 'electronics'], ['PGEL', 'PG Electroplast', 'electronics'], ['GENUSPOWER', 'Genus Power Infrastructures', 'power'], ['HBLENGINE', 'HBL Engineering', 'power'], ['TITAGARH', 'Titagarh Rail Systems', 'rail'], ['JWL', 'Jupiter Wagons', 'rail'], ['BLUEJET', 'Blue Jet Healthcare', 'cdmo'], ['NEULANDLAB', 'Neuland Laboratories', 'cdmo'], ['CONCORDBIO', 'Concord Biotech', 'cdmo'], ['PRUDENT', 'Prudent Corporate Advisory', 'fin'], ['KFINTECH', 'KFin Technologies', 'fin'], ['SENCO', 'Senco Gold', 'consumer'], ['SAFARI', 'Safari Industries', 'consumer'], ['RAINBOW', 'Rainbow Children\'s Medicare', 'health'], ['VIJAYA', 'Vijaya Diagnostic Centre', 'health']]
    .map(([sym, name, theme]) => ({ sym, name, theme, pat: null, prev: null, rev: null, s: null, facts: [], risk: '', next: 'Not yet researched here: enter the latest PAT and score it yourself, or check the latest results on Screener first.' })),
];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// Weighted score 0-100 from the four 1-5 scores.
function score(s, w = DEFAULT_W) { if (!s) return null; let n = 0, d = 0; for (const [k] of DIMS) { const x = Number(s[k]); if (!Number.isFinite(x)) return null; n += (w[k] || 0) * clamp(x, 1, 5); d += w[k] || 0; } return d ? Math.round(((n / d - 1) / 4) * 100) : null; }
const weakest = (s) => { let k = null, v = 9; for (const [d, l] of DIMS) if (s[d] < v) { v = s[d]; k = l; } return { k, v }; };
function verdict(s, sc) { if (!s || sc == null) return 'Not analysed'; const min = Math.min(s.m, s.c, s.b, s.v); return sc >= 75 && min >= 3 ? 'Strong candidate' : sc >= 60 && min >= 2.5 ? 'Promising, verify' : 'Needs proof'; }
// Growth needed each year to reach the target in n years, and years needed at a given growth rate.
const needCagr = (pat, n, target = TARGET) => (pat > 0 && n > 0 ? (Math.pow(target / pat, 1 / n) - 1) * 100 : null);
const yearsAt = (pat, g, target = TARGET) => (pat > 0 && g > 0 ? (pat >= target ? 0 : Math.log(target / pat) / Math.log(1 + g / 100)) : null);
const inBand = (pat, lo = 100, hi = 400) => pat != null && pat >= lo && pat <= hi;
return { TARGET, DIMS, DEFAULT_W, SRC, THEMES, CANDS, score, weakest, verdict, needCagr, yearsAt, inBand };
});
