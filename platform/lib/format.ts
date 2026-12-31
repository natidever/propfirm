export const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2 });
export const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";
/** Always with cents, so live numbers keep their width. */
export const cash = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
export const signed = (n: number) => (n < 0 ? "-" : "+") + cash(Math.abs(n));
