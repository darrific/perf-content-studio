// Note images: perf.'s own line icons by note family, or a photo the team uploaded for that note.

export const noteSlug = (s: string) =>
  s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export type Family =
  | "citrus" | "floral" | "herb" | "spice" | "wood" | "amber" | "gourmand" | "fruit" | "aquatic" | "musk" | "smoke" | "other";

// first match wins, so the more specific words come first ("orange blossom" is floral, "fig leaf" is green)
const RULES: [Family, RegExp][] = [
  ["floral", /blossom|flower|floral|neroli|rose(?!mary|wood)|jasmin|iris|orris|violet(?! leaf)|tuberose|lily|lilac|peony|orchid|magnolia|ylang|gardenia|freesia|geranium|heliotrope|mimosa|carnation|osmanthus|lotus|honeysuckle|frangipani|plumeria|narcissus|hyacinth|champaca|cyclamen|daffodil|marigold|chamomile|camellia|petal/],
  ["herb", /leaf|leaves|lavender|lavandin|mint|basil|sage|rosemary|thyme|artemisia|green|tea\b|mat[eé]|grass|galbanum|clary|tarragon|herb|bamboo|ivy|fern|moss|tomato leaf|rhubarb|hay|tobacco leaf|cannabis|hemp|wormwood|absinth|davana|petitgrain|bay\b|laurel|eucalyptus|camphor|shiso/],
  ["citrus", /bergamot|lemon|orange|mandarin|tangerine|grapefruit|lime|yuzu|citron|citrus|clementine|kumquat|pomelo|bigarade|blood orange|calamansi|verbena|lemongrass/],
  ["spice", /pepper|cardamom|cinnamon|nutmeg|clove|saffron|ginger|cumin|anise|coriander|elemi|juniper|caraway|spice|spicy|paprika|chili|mace|allspice|fennel|cassia|turmeric|pimento/],
  ["gourmand", /vanilla|tonka|caramel|chocolate|cacao|cocoa|coffee|honey|praline|sugar|almond|milk|cream|candy|cotton candy|marshmallow|biscuit|cookie|bread|butter|pistachio|hazelnut|nut|chestnut|licorice|liquorice|maple|toffee|meringue|dulce|whipped|popcorn|benzoin/],
  ["fruit", /apple|pear|peach|plum|berr|raspberry|strawberry|cassis|currant|pineapple|cherry|fig|melon|mango|apricot|lychee|litchi|passion|pomegranate|coconut|banana|quince|guava|papaya|kiwi|date|grape|nectarine|fruit|watermelon|cranberry|blueberry/],
  ["aquatic", /sea|marine|aquatic|water|ozon|salt|calone|rain|air|oceanic|seaweed|algae|ice|mineral|metallic|cucumber|aldehyde/],
  ["smoke", /leather|suede|tobacco|smoke|tar\b|birch tar|cade|whisk|rum\b|cognac|bourbon|gunpowder|burnt|\bash\b|asphalt|rubber|oil/],
  ["amber", /amber|ambrox|ambergris|labdanum|incense|olibanum|frankincense|myrrh|resin|opoponax|styrax|balsam|tolu|peru|copal|cistus|elemi/],
  ["wood", /cedar|sandal|vetiver|oud|agarwood|guaiac|birch|cypress|pine|wood|patchouli|cashmeran|oak|ebony|papyrus|cypriol|nagarmotha|rosewood|teak|fir|spruce|bark|root|earth|soil|truffle|mushroom|akigalawood|iso e/],
  ["musk", /musk|powder|cashmere|cotton|soap|clean|white|skin|velvet|suede musk|ambrette|civet|castoreum|animal|lactone|silk/],
];

export function familyOf(note: string): Family {
  const n = note.toLowerCase();
  for (const [f, re] of RULES) if (re.test(n)) return f;
  return "other";
}

type Ctx = CanvasRenderingContext2D;

/** Draws a note icon centred on (cx, cy) with radius r: a cream disc with a red line drawing. */
export function drawNoteIcon(ctx: Ctx, note: string, cx: number, cy: number, r: number, photo?: HTMLImageElement | null,
  colors = { disc: "#f0e7cc", line: "#b71f2f" }) {
  ctx.save();
  ctx.fillStyle = colors.disc;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  if (photo) {
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
    // note photos are prepared as squares (cut-outs with a margin, other photos cropped), so fill the circle
    const box = r * 2;
    const k = Math.max(box / photo.naturalWidth, box / photo.naturalHeight);
    const w = photo.naturalWidth * k, h = photo.naturalHeight * k;
    ctx.drawImage(photo, cx - w / 2, cy - h / 2, w, h);
    ctx.restore();
    return;
  }
  const s = r / 24; // icons are drawn on a 48×48 grid centred on 0,0
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.strokeStyle = colors.line;
  ctx.fillStyle = colors.line;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const P = () => ctx.beginPath();
  switch (familyOf(note)) {
    case "citrus": { // a citrus wheel
      P(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; P(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 12); ctx.stroke(); }
      P(); ctx.arc(0, 0, 2, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "floral": { // five petals
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
        P(); ctx.ellipse(Math.cos(a) * 7.5, Math.sin(a) * 7.5, 6, 4.2, a, 0, Math.PI * 2); ctx.stroke();
      }
      P(); ctx.arc(0, 0, 2.6, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "herb": { // a leaf with veins
      P(); ctx.moveTo(-11, 11); ctx.quadraticCurveTo(-12, -10, 11, -11); ctx.quadraticCurveTo(10, 11, -11, 11); ctx.stroke();
      P(); ctx.moveTo(-13, 13); ctx.lineTo(6, -6); ctx.stroke();
      for (const t of [-3, 2]) { P(); ctx.moveTo(t, -t); ctx.lineTo(t - 5, -t - 1); ctx.moveTo(t, -t); ctx.lineTo(t + 1, -t + 5); ctx.stroke(); }
      break;
    }
    case "spice": { // star anise
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.save(); ctx.rotate(a);
        P(); ctx.moveTo(0, -2.5); ctx.quadraticCurveTo(3.4, -8, 0, -13); ctx.quadraticCurveTo(-3.4, -8, 0, -2.5); ctx.stroke();
        ctx.restore();
      }
      P(); ctx.arc(0, 0, 1.8, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "wood": { // tree rings
      for (const rr of [12, 8, 4]) { P(); ctx.ellipse(0.5, 0, rr, rr * 0.92, 0.3, 0, Math.PI * 2); ctx.stroke(); }
      P(); ctx.moveTo(6, -10); ctx.lineTo(3, -4); ctx.stroke();
      break;
    }
    case "amber": { // a resin drop with a facet
      P(); ctx.moveTo(0, -13); ctx.bezierCurveTo(8, -3, 10, 2, 10, 5); ctx.arc(0, 5, 10, 0, Math.PI); ctx.bezierCurveTo(-10, 2, -8, -3, 0, -13); ctx.stroke();
      P(); ctx.moveTo(-4.5, 3); ctx.quadraticCurveTo(-4.5, 9, 1, 10); ctx.stroke();
      break;
    }
    case "gourmand": { // a vanilla flower over a pod
      P(); ctx.moveTo(-12, 10); ctx.quadraticCurveTo(0, 2, 12, -10); ctx.stroke();
      P(); ctx.moveTo(-10, 12); ctx.quadraticCurveTo(2, 4, 13, -7); ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3;
        P(); ctx.ellipse(-4 + Math.cos(a) * 4.5, -4 + Math.sin(a) * 4.5, 4, 2.6, a, 0, Math.PI * 2); ctx.stroke();
      }
      break;
    }
    case "fruit": { // a cherry pair
      P(); ctx.arc(-5.5, 7, 5.5, 0, Math.PI * 2); ctx.stroke();
      P(); ctx.arc(6.5, 5, 5.5, 0, Math.PI * 2); ctx.stroke();
      P(); ctx.moveTo(-5, 1.5); ctx.quadraticCurveTo(-2, -8, 4, -12); ctx.moveTo(6, -0.5); ctx.quadraticCurveTo(5, -7, 4, -12); ctx.stroke();
      P(); ctx.moveTo(4, -12); ctx.quadraticCurveTo(10, -15, 13, -10); ctx.quadraticCurveTo(8, -8, 4, -12); ctx.stroke();
      break;
    }
    case "aquatic": { // waves
      for (const y of [-7, 0, 7]) {
        P(); ctx.moveTo(-13, y);
        for (let x = -13; x < 13; x += 6.5) ctx.quadraticCurveTo(x + 1.6, y - 3.5, x + 3.25, y), ctx.quadraticCurveTo(x + 4.9, y + 3.5, x + 6.5, y);
        ctx.stroke();
      }
      break;
    }
    case "musk": { // a soft cloud
      P(); ctx.moveTo(-11, 6); ctx.arc(-6, 2, 5, Math.PI * 0.6, Math.PI * 1.55); ctx.arc(1, -3, 7, Math.PI * 1.1, Math.PI * 1.95);
      ctx.arc(8, 2, 5, Math.PI * 1.4, Math.PI * 0.45); ctx.closePath(); ctx.stroke();
      P(); ctx.moveTo(-8, 11); ctx.lineTo(6, 11); ctx.stroke();
      break;
    }
    case "smoke": { // curls of smoke
      for (const x of [-6, 0, 6]) {
        P(); ctx.moveTo(x, 13); ctx.bezierCurveTo(x - 5, 6, x + 5, 2, x, -4); ctx.bezierCurveTo(x - 4, -8, x + 2, -11, x, -13); ctx.stroke();
      }
      break;
    }
    default: { // a perfume drop
      P(); ctx.moveTo(0, -13); ctx.bezierCurveTo(7, -4, 10, 0, 10, 4); ctx.arc(0, 4, 10, 0, Math.PI); ctx.bezierCurveTo(-10, 0, -7, -4, 0, -13); ctx.stroke();
    }
  }
  ctx.restore();
}
