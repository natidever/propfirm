// What Tron and BNB Chain wallets and payments look like, to catch a wrong copy before money is sent.
export const WALLET_FORMAT = { pattern: "T[1-9A-HJ-NP-Za-km-z]{33}|0x[0-9a-fA-F]{40}", title: "A Tron address starts with T, a BNB Chain address with 0x", autoComplete: "off", spellCheck: false };
export const TX_FORMAT = { pattern: "(0x)?[0-9a-fA-F]{64}", title: "The transaction ID is 64 letters and numbers, sometimes with 0x in front", autoComplete: "off", spellCheck: false };

export const networkOf = (wallet: string) => (wallet.startsWith("T") ? "Tron (TRC20)" : wallet.startsWith("0x") ? "BNB Chain (BEP20)" : "Unknown network");
/** Where staff can see a payment. Tron's IDs have no 0x. */
export const txLink = (tx: string) => (/^0x[0-9a-f]{64}$/i.test(tx) ? `https://bscscan.com/tx/${tx}` : /^[0-9a-f]{64}$/i.test(tx) ? `https://tronscan.org/#/transaction/${tx}` : null);
