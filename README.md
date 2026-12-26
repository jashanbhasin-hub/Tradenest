# TradeNest

A Windows desktop app for Indian stocks (NSE): live charts, a watchlist, **alerts on chart readings for every stock you watch**,
pattern detection, and a chart-based **bias signal with backtested hit rates**.
It never places orders. It is a charting and alerting tool, not a source of predictions or advice.

## 1. Install (one time)
1. Install Node.js (LTS) from https://nodejs.org if you have not.
2. Unzip this folder, open Terminal in it, then run:
       setup.bat
3. Start the app:
       npm start
   (Closing the window keeps the app and your alerts running. Quit from the tray icon near the clock.)

Optional: `npm run build` makes a `.dmg` in `dist/`. It is not code-signed, so the first time: right-click the app, Open, Open.

## 2. Pick a data source (Settings tab)
| Source | Real time? | Cost | Notes |
|---|---|---|---|
| **Free (Yahoo Finance)** | Delayed | Free | Unofficial and can break or rate-limit. Keep the watchlist to ~20 stocks. Default. |
| **Zerodha Kite** | Live | Kite Connect data plan (check Zerodha for current price) | Needs a Kite Connect app, see below. |
| **Demo** | Simulated | Free | Made-up prices to explore the app, even at weekends. |

### Zerodha setup
1. At https://developers.kite.trade create an app. Set its **Redirect URL** to `http://127.0.0.1:5678/callback`.
2. In TradeNest: Settings, choose Zerodha Kite, paste the API key and secret, Save, then **Log in to Zerodha**.
3. Log in again once each trading day (Zerodha tokens expire around 6 AM).
Your key, secret and token are stored encrypted in Windows encrypted storage. Check Zerodha's terms on displaying their data in your own tools; keep this app for your own use.

## 3. Using it
- **Sector lists:** the dropdown above the watchlist switches between **My Watchlist** and 17 sector lists (Banks, IT, Pharma, ...) holding about 950 NSE stocks, each tagged Large / Mid / Small / Micro cap. Tier buttons narrow a sector to one cap tier. Only the stocks you are looking at are loaded and checked for alerts, so with free Yahoo data pick a tier (or a small sector) rather than a big list. Add or remove stocks in any list; Settings has a button to restore the defaults. The lists are a starter set compiled from memory: tiers are approximate and a symbol that has been renamed or delisted shows "err" (remove it with the x). An alert set to "All stocks in this list" follows whichever list is on screen.
- **Chart window (TradingView-style):** chart types Candles, Hollow candles, Bars, Line, Area, Baseline, Heikin-Ashi, Renko and Point & Figure; timeframes 1m to 1h, Day, Week, Month, Quarter and Year (weekly and longer are built from daily candles, so free Yahoo data shows about 10 years); 60 indicators (search box, editable settings, overlays on the price and the rest in their own panes); Compare with up to 6 other stocks; % / Log / Invert scale; a Back / Forward button pair (Alt + arrows) to return to the previous chart; and a left toolbar of drawing tools (trend line, ray, extended line, info line, horizontal and vertical lines, cross line, parallel channel, pitchfork, Fib retracement, Fib extension, Fib time zones, Gann fan, rectangle, ellipse, triangle, arrow, brush, highlighter, text, price label, measure, long and short position, zoom box) with magnet, keep-drawing, lock, hide, undo / redo and per-stock saving. Indicators, volume and drawings are not drawn on Renko or Point & Figure charts.
- **Top setups window:** the box at the top of the right panel lists the strongest bullish and bearish stocks for the scanner you pick: the Monthly + Weekly + Daily confluence scan (patterns and momentum agreeing on three timeframes), Golden / Death cross, RSI reversal, 52-week high / low breakout, MACD crossover, Supertrend flip, volume breakout, Bollinger squeeze breakout, strong trend (ADX) and gap up / down. Choose to scan all large caps, the list on screen, or the whole universe (slow).
- **Themes & Compounders window (top right button):** nine themes with multi-year tailwinds (AI compute and data centres, power and grid, defence, electronics manufacturing, financialisation, pharma CDMO, railways, healthcare services, premium consumption) and a shortlist of companies with FY26 PAT of Rs 100-400 Cr, scored 1-5 on management quality, scalability, balance sheet and earnings visibility with weights you can change. It shows the growth each company needs to reach Rs 1,000 Cr PAT, the years it takes at a growth rate you choose, the key risks and what to verify. Seven profit figures were read from FY26 results coverage in December 2026; the scores and theme strengths are judgements, and about 17 further names are listed unscored for you to fill in. You can edit numbers, add your own companies, and save the shown stocks as a watchlist. Not advice.
- **Swing trades box (top right button):** up to 7 long and 7 short ideas for 3 to 90 day holds. Each must pass a checklist: a trend (price against the 20, 50 and 200 EMA, ADX), a fresh trigger (20-day breakout or breakdown on volume, pullback to the 20 EMA, or a MACD turn), momentum (RSI, MACD histogram, money flow) agreeing, the weekly chart not against it, popular scanners agreeing, a strong sector (weak for shorts), and where you have entered them, supportive fundamentals (growing PAT, falling debt, strong guidance; the inverse for shorts). Every idea shows entry, stop, two targets, risk, an estimated time to target and the reasons, and is back-tested on that stock's own past setups. "Chart with levels" draws entry, stop and targets on the chart. Fundamentals are known for only a handful of stocks (seven were read from FY26 results coverage); add more in the box. Ideas without fundamentals are marked "Technical + sector". Positional shorts need the stock's futures. These are ranked checklist ideas, not predictions or advice.
- **Watchlist:** search NSE stocks and indices (NIFTY 50, NIFTY BANK...) at the top left. Each row shows a daily bias.
- **Chart:** 1m to 1d, EMA 20/50/200, Bollinger Bands, Supertrend, RSI, support/resistance lines, pattern markers.
  Press **+ Price alert** and click the chart to alert at that price.
- **Signals tab:** a score from -100 to +100 with the reasons (trend, RSI, MACD, Supertrend, patterns), nearby levels, and a table of how each
  pattern performed on that stock's own history compared with an ordinary candle. Small samples are marked with *.
- **Alerts tab:** EMA crossovers, RSI levels, MACD cross, Bollinger breakout, volume spike, big candle, Supertrend flip, any/bullish/bearish/specific pattern,
  bias turning bullish/bearish, and price levels. Apply to **all watchlist stocks** or one. **Backtest it** shows how the rule did historically.
  Candle alerts fire once, when the candle closes. Alerts show a Windows notification with sound, and optionally go to Telegram.

### Telegram on your phone
Create a bot with @BotFather, paste its token in Settings, send the bot any message, press **Detect chat ID**, tick "Send alerts to Telegram".

## Limits worth knowing
- Alerts only run while the app is open and your PC is awake (the app asks Windows not to suspend it).
- Indian market holidays are not known; on a holiday there are simply no ticks.
- Pattern detection is rule-based and simplified. Two traders can read the same chart differently.
- Free mode is delayed, so a candle is treated as finished only once the next candle appears or 20 minutes pass.

## Tests
`npm test` runs 34 tests (indicators vs textbook values, pattern detection, no-look-ahead, alert timing, provider parsing).
`test/smoke.js` launches the real app with demo data (needs a display; used with xvfb on Linux).

## Licences
Charts: TradingView Lightweight Charts (Apache-2.0, includes its required attribution logo). Zerodha client: `kiteconnect` (MIT).
