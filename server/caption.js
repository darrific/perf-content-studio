// Instagram captions written by Claude.
//
// Credentials: ANTHROPIC_API_KEY (or an `ant auth login` profile on the machine running the server).
// CAPTION_MODEL overrides the model (default claude-opus-5-5).
import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();
const MODEL = process.env.CAPTION_MODEL || "claude-opus-5-5";

const SYSTEM = `You write Instagram captions for perf., a fragrance shop selling full bottles, gift sets and decants.
Voice: warm, confident, a little playful; never cheesy, never pushy. Short lines. Speak to the reader as "you".

Write one caption for the carousel post described by the user. Structure:
1. A hook line (no more than 10 words) that makes someone stop scrolling.
2. Two to four short lines on how it smells and when to wear it, using the notes, accords and seasons given. Translate notes into feelings; don't just list them.
3. If a price is given, one line with it exactly as written. If it's a set, say what's inside.
4. A call to action: DM to order / tap the link in bio (pick one).
5. A blank line, then 8 to 12 relevant hashtags, always including #perf and #fragrance.

Rules: at most 3 emoji in the whole caption. Never mention Fragrantica, ratings sites, review counts or "community votes". Never invent facts that aren't in the details (no claims about ingredients, longevity hours, or awards). Reply with the caption text only: no preamble, no quotes, no markdown.`;

function describe(p) {
  const lines = [];
  const one = (x, label) => {
    const s = x.stats || {};
    lines.push(`${label}: ${x.brand ? x.brand + " " : ""}${x.name}`);
    if (s.accords?.length) lines.push(`  Main accords: ${s.accords.slice(0, 6).map((a) => a[0]).join(", ")}`);
    if (s.notes) {
      for (const [k, v] of Object.entries(s.notes)) if (v?.length) lines.push(`  ${k} notes: ${v.slice(0, 8).join(", ")}`);
    }
    if (s.longevityLabel) lines.push(`  Longevity: ${s.longevityLabel}`);
    if (s.sillageLabel) lines.push(`  Projection: ${s.sillageLabel}`);
    if (s.bestSeasons?.length) lines.push(`  Best in: ${s.bestSeasons.join(", ")}${s.daypart ? `, ${s.daypart}` : ""}`);
    if (s.gender) lines.push(`  Marketed: ${s.gender}`);
  };
  if (p.kind === "set") {
    lines.push(`Post type: gift set "${p.name}"`);
    if (p.price) lines.push(`Set price: ${p.price}`);
    (p.items || []).forEach((x, i) => one(x, `Item ${i + 1}`));
  } else {
    lines.push("Post type: single fragrance");
    if (p.price) lines.push(`Price: ${p.price}`);
    one(p, "Fragrance");
  }
  if (p.notes) lines.push(`Extra direction from the team: ${p.notes}`);
  return lines.join("\n");
}

export async function caption(req, res) {
  const p = req.body;
  if (!p || typeof p !== "object" || !p.name) return res.status(400).json({ error: "Missing post details." });
  const details = describe(p).slice(0, 8000);
  try {
    const msg = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [{ role: "user", content: details }],
    });
    if (msg.stop_reason === "refusal") return res.status(422).json({ error: "Claude declined to write this caption. Try rewording the extra direction." });
    const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
    res.json({ caption: text });
  } catch (e) {
    console.error("[caption]", e?.status ?? "", e?.message ?? e);
    if (e instanceof Anthropic.AuthenticationError || /authentication method/i.test(e?.message ?? "")) return res.status(503).json({ error: "The server's Claude API key is missing or invalid." });
    if (e instanceof Anthropic.RateLimitError) return res.status(429).json({ error: "Claude is busy. Try again in a minute." });
    if (e instanceof Anthropic.APIConnectionError) return res.status(502).json({ error: "Couldn't reach Claude. Check the server's internet connection." });
    res.status(502).json({ error: "Caption generation failed. Try again." });
  }
}
