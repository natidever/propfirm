# Design

The client's reference is AquaFunded (`../Design Inspo`): deep navy with one strong blue. The whole site is dark (the client asked for it on 1 January 2027). Public pages are bold; signed-in pages are calm. Tokens live in `app/globals.css`.

- **Colour:** near-black navy pages, `raised` a step lighter for the side menu and quiet panels. `blue` fills the main action and the current choice; blue text uses the lighter `link`. White text sits on `up` and `down`, never on `ok` and `danger`, which are for text. Green, amber and red mean profit, warning and loss, never decoration.
- **Navy fields:** `.dawn` (lit from below) opens the home page, without a chart (the client removed it), and holds the challenge charts on other pages. The footer is plain navy and small. `.navy` (lit from the corner) is for the platform section and the price panel. On public pages they alternate with `ground` and `tint`. Signed-in pages use navy for the price panel only. Sign-in pages put the form beside `.dawn`.
- **Challenge chart (`ChallengeChart`, `FailChart`):** an example account as white and blue candles over the stepped daily limit. Always labelled "Example account".
- **Dollar scale (in `ChallengePicker`):** where an account passes, starts and fails, to scale. Show limits in dollars first, then percent.
- **Striped bar (`.meter`, `Gauge`):** every limit and target. Light blue while there is room, amber under half, red under a quarter; green for profit made.
- **Type:** Onest, weight 600 for headings and figures, numbers all the same width.
- **Shape:** buttons and fields 10px corners, cards 16px, large public panels 24px, thin borders. Shadows only on things that float.
- **Trading screen:** separate panels on near-black, so the chart, prices, ticket and trades are easy to tell apart.
- **Icons:** Lucide shapes, 1.8 stroke, in the menu only.
- **Pictures:** `app/desk.png` is a capture of our own trading screen with BiQuote's EUR/USD prices, taken 1 January 2027. Retake it from the real screen when the screen changes.
