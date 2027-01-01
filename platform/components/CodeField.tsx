"use client";

import { useState, useTransition } from "react";
import { checkCode } from "@/lib/actions";

/** A discount code. It is sent with the form, and the database checks it again when paying. */
export function CodeField({ onDiscount }: { onDiscount: (percent: number) => void }) {
  const [code, setCode] = useState(""), [answer, setAnswer] = useState<{ percent?: number; error?: string }>({});
  const [busy, start] = useTransition();
  const apply = () => code.trim() && start(async () => { const a = await checkCode(code); setAnswer(a); onDiscount(a.percent ?? 0); });
  return (
    <div>
      <label htmlFor="code" className="mb-1.5 block text-[0.88rem] text-white/85">Promo code</label>
      <div className="flex gap-2">
        <input id="code" name="p_code" value={code} maxLength={20} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="field min-w-0 uppercase" aria-describedby="code-answer"
          onChange={(e) => { setCode(e.target.value); setAnswer({}); onDiscount(0); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } }} />
        <button type="button" onClick={apply} disabled={busy || !code.trim()} className="btn border border-white/50 text-white hover:not-disabled:bg-white/10">{busy ? "Checking…" : "Apply"}</button>
      </div>
      <p id="code-answer" role="status" className="mt-2 text-[0.88rem] font-semibold empty:hidden">{answer.error ?? (answer.percent ? `${answer.percent}% off` : "")}</p>
    </div>
  );
}
