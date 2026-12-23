/**
 * Creates the first admin (an owner) of the CMS. After that, owners invite
 * everyone else from the admin's "Admins" page.
 *
 *   npm run cms:create-owner -- you@example.com
 *   npm run cms:create-owner -- you@example.com --link
 *   npm run cms:create-owner -- you@example.com --site=http://localhost:3000
 *
 * Without --link, Supabase emails an invite. With --link (for example while
 * custom SMTP isn't set up), no email is sent: the script prints a one-time
 * sign-in link instead. Treat that link like a password and open it yourself.
 * Either way the link lands on <site>/auth/callback, which then asks for a
 * new password. If the email already has an account, it is made an owner and
 * gets a password-reset link.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY (.env.local)
 * and ADMIN_PATH set on the site the link points to.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const ROOT = path.resolve(import.meta.dirname, "..");
for (const file of [".env.local", ".env"]) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const args = process.argv.slice(2);
const email = (args.find((a) => !a.startsWith("--")) || "").trim().toLowerCase();
const linkOnly = args.includes("--link");
const site = (args.find((a) => a.startsWith("--site="))?.slice(7) || "https://discountpeptides.vercel.app").replace(/\/+$/, "");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("Usage: npm run cms:create-owner -- <email> [--link] [--site=https://…]");
  process.exit(1);
}
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) in .env.local first.");
  process.exit(1);
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const redirectTo = `${site}/auth/callback`;

let userId: string | undefined;
let link: string | undefined;

if (!linkOnly) {
  const invited = await db.auth.admin.inviteUserByEmail(email, { redirectTo });
  if (!invited.error) userId = invited.data.user?.id;
  else console.log(`No invite email sent (${invited.error.message}); making a one-time link instead.`);
}
if (!userId) {
  const asInvite = await db.auth.admin.generateLink({ type: "invite", email, options: { redirectTo } });
  const generated = asInvite.error ? await db.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo } }) : asInvite;
  if (generated.error) {
    console.error(`Could not create the user: ${generated.error.message}`);
    process.exit(1);
  }
  userId = generated.data.user?.id;
  link = generated.data.properties?.action_link;
}
if (!userId) {
  console.error("Supabase did not return a user id.");
  process.exit(1);
}

const { error } = await db.from("admins").upsert({ user_id: userId, email, role: "owner" }, { onConflict: "user_id" });
if (error) {
  console.error(`The user exists, but adding them to admins failed: ${error.message}`);
  process.exit(1);
}

console.log(`${email} is an owner.`);
if (link) {
  console.log("\nOne-time sign-in link (valid about 24 hours; anyone with it can sign in as this owner):\n");
  console.log(link);
} else {
  console.log(`Invite email sent. The link opens ${redirectTo}, then asks for a password.`);
}
