// pnpm demo: runs the app on a temporary database. Everything is forgotten when it stops.
import { spawn } from "node:child_process";
import { startFake } from "./fake-supabase.mjs";

const { db } = await startFake(54399);
await db.exec("update settings set demo_pay = true");
console.log("\nTrader: sam@demo.test   Staff: staff@demo.test   Password: demo-password\n");
spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev"], {
  stdio: "inherit",
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54399", NEXT_PUBLIC_SUPABASE_ANON_KEY: "demo" },
}).on("exit", (code) => process.exit(code ?? 0));
