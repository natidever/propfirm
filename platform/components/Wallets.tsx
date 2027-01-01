import type { Settings } from "@/lib/data";

/** Where to send USDT. */
export function Wallets({ settings, className }: { settings: Settings; className: string }) {
  const wallets = [["Tron (TRC20)", settings.pay_to], ["BNB Chain (BEP20)", settings.pay_to_bnb]].filter(([, address]) => address);
  return (
    <div className="space-y-2">
      {wallets.map(([network, address]) => <div key={network} className={`rounded-[10px] p-3 ${className}`}><p className="text-[0.82rem]">USDT on {network}</p><p className="mt-0.5 font-mono text-[0.82rem] break-all select-all">{address}</p></div>)}
      <p className="text-[0.82rem]">Send USDT only, on the network shown. Anything else is lost.</p>
    </div>
  );
}
