import { NavLink } from "@/components/NavLink";
import { Shell } from "@/components/ui";
import { requireStaff } from "@/lib/data";

/** Every staff page checks for staff itself too: a layout is not run again when moving between pages. */
export default async function StaffLayout({ children }: LayoutProps<"/staff">) {
  return (
    <Shell me={await requireStaff()}>
      <div className="space-y-4">
        <h1 className="text-[1.75rem] font-semibold tracking-[-0.025em]">Staff</h1>
        <nav aria-label="Staff pages" className="-mx-1 flex gap-1 overflow-x-auto px-1">
          <NavLink href="/staff" exact>To do</NavLink>
          <NavLink href="/staff/traders">Traders</NavLink>
          <NavLink href="/staff/partners">Partners</NavLink>
          <NavLink href="/staff/prices">Prices and rules</NavLink>
          <NavLink href="/staff/certificates">Certificates</NavLink>
          <NavLink href="/staff/codes">Codes and news</NavLink>
        </nav>
      </div>
      {children}
    </Shell>
  );
}
