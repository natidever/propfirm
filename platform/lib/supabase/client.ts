"use client";

import { createBrowserClient } from "@supabase/ssr";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./env";

/** The trading screen talks to the database directly: fewer steps between a click and a fill. */
export const getBrowserClient = () => createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
