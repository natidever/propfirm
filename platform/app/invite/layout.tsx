import { NavLink } from "@/components/NavLink";
import { Shell } from "@/components/ui";
import { requireMe } from "@/lib/data";

/** The pages check for a signed-in person themselves too: a layout is not run again when moving between pages. */
export default async function InviteLayout({ children }: LayoutProps<"/invite">) {
  return (
    <Shell me={await requireMe()}>
      <div className="space-y-4">
        <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">Partner program</h1>
        <nav aria-label="Partner pages" className="-mx-1 flex gap-1 overflow-x-auto px-1"><NavLink href="/invite" exact>Affiliate</NavLink><NavLink href="/invite/sponsorship">Sponsorship</NavLink></nav>
      </div>
      {children}
    </Shell>
  );
}
