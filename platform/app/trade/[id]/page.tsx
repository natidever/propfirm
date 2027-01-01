import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { TradeDesk } from "@/components/trade/TradeDesk";
import { getNews, getOffer, requireMe, rows, type Account } from "@/lib/data";
import { usd } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Trade" };

export default async function TradePage({ params }: PageProps<"/trade/[id]">) {
  const [me, { id }, db, { settings }] = await Promise.all([requireMe(), params, createClient(), getOffer()]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [a] = await rows<Account>(db.from("account_list").select("*").eq("id", id));
  if (!a) notFound();
  if (!a.phase || !a.started_at) redirect("/dashboard");
  const { rules } = a, news = a.funded ? await getNews() : [];
  return <TradeDesk id={a.id} name={`${usd(a.size)} ${a.plan_name}`} size={a.size} steps={rules.targets.length} daily={rules.daily} overall={rules.overall} minDays={rules.min_days} demo={settings.demo_prices} mine={a.trader === me.id} news={news} newsMinutes={settings.news_minutes} />;
}
