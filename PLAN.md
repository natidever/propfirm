# Trade: build plan

A forex prop firm with its own simulated trading platform. No broker, no cTrader.
Based on the client's round 1 and round 2 answers. Where his ticks and notes disagree, this plan follows his notes.
Build the steps in order. Each step ends with its check passing.

## 1. What we build with

| Part | Choice | Why |
|---|---|---|
| Chart | KLineChart 10 (Apache 2.0, free) | The client asked for it. Candles, indicators and drawing tools are built in |
| Website | The existing Next.js app in `platform/` | Join, buying, payouts and staff pages are already built |
| Trade engine | Functions inside the Supabase Postgres database | Money and rules change together or not at all, and a browser cannot fake a price |
| Clock | Supabase Cron, one run each second | No extra server to host |
| Prices for now | BiQuote, read by the database once a second | Free and needs no key. No uptime promise, so for testing. Made-up prices remain for local demos |
| Prices at launch | A small Node.js program that sends a provider's prices to the same function | Only the source changes, not the engine |

The browser sends "buy 1 lot EUR/USD". It never sends a price or a profit. The database does all the calculations.

## 2. How trading is calculated

**Words**
- **Bid / ask:** the price you sell at / the price you buy at. Ask is always a little higher. The gap is the spread, which is the trader's cost.
- **Lot:** trade size. 1 lot = 100,000 units of the first currency. The smallest trade is 0.01 lot.
- **Pip:** 0.0001, or 0.01 for pairs with JPY.

**Opening and closing**

| | Opens at | Closes at | Earns when |
|---|---|---|---|
| Buy | ask | bid | price rises |
| Sell | bid | ask | price falls |

**Profit**

    direction = 1 for buy, -1 for sell
    profit in second currency = (close price - open price) x lots x 100,000 x direction
    profit in USD = that x value of the second currency in USD now

Value of the second currency in USD: 1 for EUR/USD; 1 / USDJPY for USD/JPY; GBPUSD for EUR/GBP.

- Example 1: buy 1 lot EUR/USD at 1.10010, close at 1.10210. 0.00200 x 100,000 = **+$200**
- Example 2: sell 0.5 lot USD/JPY at 150.000, close at 150.300. -0.300 x 50,000 = -15,000 JPY. / 150.300 = **-$99.80**

**Account**

    balance     = starting size + profit of closed trades
    equity      = balance + profit of open trades now
    margin used = lots x 100,000 x value of the first currency in USD / leverage
    free margin = equity - margin used

A new trade is refused when its margin is more than the free margin.

**Orders**
- Market: fills at once at the current price. Refused if the price is more than 10 seconds old or the market is closed.
- Limit and stop: wait, then fill at the current price once the level is reached.
- Stop loss and take profit: close the trade once the closing price reaches the level. They fill at the current price, which can be past the level after a jump.

## 3. What happens every second

One database function, `tick()`, in one transaction:
1. Save new prices and update the one-minute candle for each pair.
2. Fill waiting orders whose level was reached.
3. Close trades whose stop loss or take profit was reached.
4. Recalculate the equity of each account with open trades, and raise its highest equity.
5. If equity is at or below the failing level: close all trades and fail the account.
6. If the target is met with no open trades and enough trading days: pass the step.

At 00:00 UTC, the day's starting balance is saved for the daily limit.
Market hours: Sunday 22:00 to Friday 22:00 UTC (to confirm). Fake prices can ignore them in the demo.

## 4. Rules

| Rule | Value |
|---|---|
| Daily loss | 3% of account size below the day's starting balance, open trades count |
| Overall loss | 8% of account size below the starting balance |
| Overall loss, funded one-step and instant | 8% below the highest equity, and stops rising at the starting balance |
| Targets | One step 8%. Two steps 5%, 8%. Three steps 5%, 8%, 5% |
| Time | No limit (the client removed the 30 days on 1 January 2027), at least 3 trading days per step |
| First payout | 14 days and 5 trading days (the client chose 5 on 1 January 2027). His 1% minimum profit is always met, because nothing is paid below the 3% buffer |
| Buffer | The first 3% of profit is never paid out |
| Payouts | 80% to the trader, every 14 days, $200 minimum, paid within 3 working days |
| Growth | 15% each time, after 10% profit over 3 months and 2 payouts, when staff agree |
| Affiliates | 15% of every payment of a trader they invited (the client chose 15% on 1 January 2027), paid from $50 (assumed) |
| Retry | 15% off after a failed challenge. Half price once after a failed funded account |
| Identity | Before funding. Instant accounts: before the first payout |
| Sizes | $5k, $10k, $20k, $25k, $50k, $100k, $200k |
| Pay after pass | $5 to start, activation fee after passing. One step and two steps |
| News | Funded accounts: no opening or closing from 5 minutes before to 5 minutes after big news on either currency (the client chose 5). Staff see these trades on the payout and refuse it |
| Payments | USDT on Tron and on BNB Chain. Staff check each payment by hand |
| Changing prices and rules | Staff can, on the Staff pages. Accounts keep the rules they were bought with. Wallets and the demo switches can only be changed in the database, so a stolen staff password cannot move customers' money |
| Refunds | None after paying (the client chose this on 1 January 2027) |
| Legal pages | A draft in `platform/lib/legal.ts`, with a draft note on each page. Before launch: company facts, how long data is kept, a lawyer's approval, then `DRAFT = false` |
| Identity documents | In the private storage bucket `identity`. The trader adds them in Settings; only staff can open them, through links that work for one minute |
| CFDs | Gold, silver (1:20), US and UK oil, US30, US500, NAS100, UK100, JP225 (1:10), the client's choice. Built, but off (`settings.cfds`) until their live prices are compared with another source |
| Most per trader | $500,000 in open accounts together |

Prices per challenge type are in his round 2 answers (database table `questionnaire_responses`).

## 5. New tables

- `symbols`: pair, decimals, spread, latest bid and ask
- `candles`: open, high, low, close for each of the six chart periods. Four-hour candles start at 17:00 New York time, like the forex day
- `positions`: account, pair, buy or sell, lots, open price, stop loss, take profit, close price, profit
- `orders`: waiting limit and stop orders

`accounts` loses the cTrader number and the typed-in balance.

## 6. Build steps

1. **DONE. Engine.** Tables, `open_trade`, `close_trade`, `set_stops`, `place_order`, `cancel_order`, `tick`.
   Check: tests for both examples above, all three currency cases, spread, margin, stop loss, limit orders, each failing rule, and that a trader cannot touch another trader's account.
2. **DONE. New rules and prices.** Section 4 replaces the old rules. Remove cTrader fields and staff balance entry.
   Check: the existing rule tests, updated, pass.
3. **DONE. Trading screen.** Pair list, chart, buy and sell with lots, stop loss and take profit, open trades with live profit, closed trades, and bars showing how close the account is to failing or passing. Works on a phone.
   Check: a browser run opens, watches and closes a trade, and the numbers match the engine.
4. **Pay after pass, growth.** (The payout buffer is done.)
   Check: tests for each.
5. **Put it online.** Run the two SQL files in Supabase (the second starts the one-second job), deploy to Netlify.
   Check: a full trader and staff run on the live site, and PropFirmEmerge still works.
6. **Launch extras.** Discount codes, affiliates, certificates, leaderboard.
7. **Real prices.** Connect the provider the client chooses.
   Check: no trade can open on an old price.

## 7. Limits to know

- **No real sales on fake prices.** We would control whether paying traders win or lose.
- **Real prices cost money.** Cheap plans are mostly personal or internal use only. One provider, Tiingo, lists $250 a month for start-ups that show prices to customers. Get permission in writing.
- **Supabase free plan:** 500 MB database and 5 GB of traffic a month. At about 1 KB a second for each open trading screen, 5 GB is roughly 1,400 screen-hours a month, shared with PropFirmEmerge. Old one-minute candles and cron logs are deleted to save space.
- **Once a second, not every price change.** One run took 0.13 seconds for 500 accounts with 1,500 open trades on a laptop; a free server is slower. Move the engine to an always-on server if there are many traders.

- **News times** come from the free Forex Factory weekly file. Its terms for business use are not confirmed: check them before launch. Staff can add news by hand.
- **Before real sales open:** end all demo accounts and clear invite money earned from demo payments. Otherwise they could be paid out as real money.

## 8. Assumed until the client answers

- Pairs: EUR/USD, GBP/USD, USD/JPY, USD/CHF, AUD/USD, USD/CAD, NZD/USD, EUR/GBP
- Leverage 1:100, no commission, no overnight fee
- Instant accounts keep the round 1 prices, with no $20,000 size
