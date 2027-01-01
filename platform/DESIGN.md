# Design

The client's reference is AquaFunded (`../Design Inspo`): deep navy and white with one strong blue. Public pages are bold; signed-in pages are white and calm. Tokens live in `app/globals.css`.

- **Colour:** white pages, `raised` grey for the side menu and quiet panels, `blue` only for the main action and the current choice. Green, amber and red mean profit, warning and loss, never decoration.
- **Navy fields:** `.dawn` (lit from below) opens the home page and holds the challenge charts. The footer is plain navy and small. `.navy` (lit from the corner) is for the platform section and the price panel. On public pages they alternate with white and `tint`. Signed-in pages use navy for the price panel only. Sign-in pages put the form on white beside `.dawn`.
- **Challenge chart (`ChallengeChart`, `FailChart`):** an example account as white and blue candles over the stepped daily limit. Always labelled "Example account". It draws itself once, at the top of the home page; on sign-in pages it is `still`.
- **Dollar scale (in `ChallengePicker`):** where an account passes, starts and fails, to scale. Show limits in dollars first, then percent.
- **Striped bar (`.meter`, `Gauge`):** every limit and target. Dark while there is room, amber under half, red under a quarter; green for profit made.
- **Type:** Onest, weight 600 for headings and figures, numbers all the same width.
- **Shape:** buttons and fields 10px corners, cards 16px, large public panels 24px, thin borders. Shadows only on things that float.
- **Trading screen:** separate white panels on grey, so the chart, prices, ticket and trades are easy to tell apart.
- **Icons:** Lucide shapes, 1.8 stroke, in the menu only.
- **Pictures:** `app/desk.png` is a capture of our own trading screen with BiQuote's EUR/USD prices, taken 1 January 2027. Retake it from the real screen when the screen changes.
