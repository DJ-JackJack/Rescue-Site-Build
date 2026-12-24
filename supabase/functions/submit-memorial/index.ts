// submit-memorial: the form on A Place for the Lost. It takes one photo, the pet's name, their story and (only if
// they chose to give one) an email, checks them, and keeps them for Taea: the photo in the private memorial-inbox
// bucket, the rest in memorial_submissions, which only editors can read. Nothing shows on the page until she approves
// it on the edit page; rejecting is silent.
// - The sender's browser has already redrawn the photo as a JPEG, so it carries no location or camera data. This
//   checks that it is a JPEG of a sensible size, and that the boxes on the form were ticked.
// - 5 a day from one email, and 20 an hour from everyone together (memorial_room, checked again by memorial_add).
// - Saving the row sends the editors a phone alert (the memorial_notify trigger asks notify-message).
// Deployed with verify_jwt off: anyone can send a memorial, and everything is checked here.

const API = Deno.env.get("SUPABASE_URL")!;
const json = (s?: string) => { try { return JSON.parse(s || "{}"); } catch { return {}; } };
const SECRET: string = json(Deno.env.get("SUPABASE_SECRET_KEYS")).default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const MAX_BYTES = 4 * 1024 * 1024; // the bucket's limit too
const BUCKET = "memorial-inbox";

// New secret keys go on the apikey header only; the legacy service_role key is a JWT and goes on both.
const keyHeaders = (k: string): Record<string, string> => (k.startsWith("sb_") ? { apikey: k } : { apikey: k, Authorization: `Bearer ${k}` });
async function rpc(name: string, args: Record<string, unknown>) {
  const r = await fetch(`${API}/rest/v1/rpc/${name}`, { method: "POST", headers: { ...keyHeaders(SECRET), "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const text = await r.text();
  if (!r.ok) throw new Error(text.slice(0, 300));
  return text ? JSON.parse(text) : null;
}

const str = (v: FormDataEntryValue | null, max: number) => (typeof v === "string" ? v.trim().slice(0, max + 1) : "");

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "POST only" });
  try {
    if (Number(req.headers.get("content-length") || 0) > MAX_BYTES + 64 * 1024) return reply(413, { error: "big" });
    const body = await req.arrayBuffer();
    if (body.byteLength > MAX_BYTES + 64 * 1024) return reply(413, { error: "big" });
    let form: FormData;
    try { form = await new Response(body, { headers: { "Content-Type": req.headers.get("content-type") || "" } }).formData(); }
    catch { return reply(400, { error: "form" }); }

    if (str(form.get("website"), 200)) return reply(200, { ok: true }); // the bot trap: say thanks, keep nothing

    const name = str(form.get("name"), 80), story = str(form.get("story"), 3000), email = str(form.get("email"), 200);
    const w = Math.round(Number(form.get("w"))), h = Math.round(Number(form.get("h")));
    if (email && (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200)) return reply(400, { error: "email" });
    if (!name || name.length > 80 || !story || story.length > 3000) return reply(400, { error: "fields" });
    if (!["ok", "age"].every(k => form.get(k) === "yes")) return reply(400, { error: "boxes" });
    const image = form.get("image");
    if (!(image instanceof File) || !(w >= 1 && w <= 4000 && h >= 1 && h <= 4000)) return reply(400, { error: "image" });
    const bytes = new Uint8Array(await image.arrayBuffer());
    if (bytes.length < 1000 || bytes.length > MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return reply(400, { error: "image" });

    if (!(await rpc("memorial_room", { p_email: email || null }))) return reply(429, { error: "slow" });

    const path = `${crypto.randomUUID()}.jpg`;
    const up = await fetch(`${API}/storage/v1/object/${BUCKET}/${path}`, {
      method: "POST", headers: { ...keyHeaders(SECRET), "Content-Type": "image/jpeg", "x-upsert": "false" }, body: bytes,
    });
    if (!up.ok) throw new Error(`storage: ${up.status} ${(await up.text()).slice(0, 200)}`);
    try {
      await rpc("memorial_add", { p_image_path: path, p_w: w, p_h: h, p_name: name, p_story: story, p_email: email || null });
    } catch (e) {
      // the details didn't save, so the photo goes too
      await fetch(`${API}/storage/v1/object/${BUCKET}`, { method: "DELETE", headers: { ...keyHeaders(SECRET), "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: [path] }) }).catch(() => {});
      const why = String(e);
      if (/slow down/.test(why)) return reply(429, { error: "slow" });
      if (/bad email/.test(why)) return reply(400, { error: "email" });
      if (/bad fields/.test(why)) return reply(400, { error: "fields" });
      throw e;
    }
    return reply(200, { ok: true });
  } catch (e) {
    console.error(String(e));
    return reply(500, { error: "fail" });
  }
});
