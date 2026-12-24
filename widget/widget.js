// İRF Snapshot in the Studio's bold poster look (lib/studio, "Parlaq"): the unit price, today's move, your stake, and gold, Bitcoin, the S&P 500 and silver on their coins. Its settings pick the ground: İRF green, or the phone's own widget color.
const M = Modifier, C = MaterialTheme.colorScheme, { Normal, SemiBold, Bold, Black } = FontWeight, middle = Alignment.CenterVertically, gap = Arrangement.spacedBy;
const HOST = "https://ismayilrifahfondu-six.vercel.app", API = HOST + "/api/widget", PORTAL = HOST + "/dashboard";
const NAMES = { gold: ["Gold", "Gold"], btc: ["Bitcoin", "BTC"], sp500: ["S&P 500", "S&P"], silver: ["Silver", "Silver"] }, USD = { gold: true, btc: true, silver: true };
// The İRF bold palette, deepened so white type holds 4.5 to 1 at every stop; the same by day and by night.
const GREEN = { ground: Brush.verticalGradient(["#0D6630", "#0A4523"]), ink: "#FFFFFF", soft: "#DFF5E7", up: "#A7F3D0", down: "#FFD9DE", line: "#A7F3D0", figure: { style: TextStyle({ brush: Brush.linearGradient(["#FFFFFF", "#D1FAE5"]) }) },
  cross: ["#FFFFFF", Color(0xB8FFFFFF)], coin: ["#FFFFFF", "#188038", "#1EA346"], glass: Color(0x24FFFFFF), glassLine: Color(0x4DFFFFFF), hair: Color(0x26FFFFFF), ghost: Color(0x12FFFFFF) };
// The phone's own widget color, which follows the wallpaper by day and by night, with the İRF greens on it.
const PHONE = { ground: C.widgetBackground, ink: C.onSurface, soft: C.onSurfaceVariant, up: ColorProvider("#166534", "#86EFAC"), down: ColorProvider("#B42318", "#FCA5A5"), line: ColorProvider("#15803D", "#4ADE80"), figure: { color: ColorProvider("#15803D", "#4ADE80") },
  cross: [ColorProvider("#188038", "#22C55E"), ColorProvider("#1EA346", "#6EE7B7")], coin: ["#16A34A", "#FFFFFF", Color(0xB8FFFFFF)], glass: C.onSurface.copy({ alpha: 0.1 }), glassLine: C.outlineVariant, hair: C.outlineVariant, ghost: C.onSurface.copy({ alpha: 0.05 }) };
const COIN = { gold: ["#F6C344", "#B7791F"], btc: ["#F7A440", "#D9730D"], sp500: ["#4F83F1", "#1D3D92"], silver: ["#D1D5DB", "#6B7280"] };   // the Studio's asset tones, bright to deep
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([k, s]) => [k, s.default]));
// The İRF cross (lib/studio/paint.ts drawMark): 8 bars in a 210 box, the deep ones and the bright ones.
const DEEP = [[78, 17, 95, 0, 95, 85, 78, 68], [210, 115, 193, 132, 142, 132, 125, 115], [132, 193, 115, 210, 115, 125, 132, 142], [0, 95, 17, 78, 68, 78, 85, 95]];
const BRIGHT = [[115, 0, 132, 17, 132, 68, 115, 85], [193, 78, 210, 95, 125, 95, 142, 78], [95, 210, 78, 193, 78, 142, 95, 125], [17, 132, 0, 115, 85, 115, 68, 132]];
const bars = (list, x = 0, y = 0, k = 1) => list.map(b => "M" + [0, 2, 4, 6].map(i => (x + b[i] * k).toFixed(1) + " " + (y + b[i + 1] * k).toFixed(1)).join("L") + "Z").join("");
const markNode = (s, deep, bright, m = M) => Canvas(m.size(s), { viewport: [210, 210] }, d => { d.drawPath({ path: Path(bars(DEEP)), color: deep }); d.drawPath({ path: Path(bars(BRIGHT)), color: bright }); });
const GLYPH = { btc: "M7 4V16M7 4H11.4C13 4 14 5.1 14 6.8C14 8.5 13 9.6 11.4 9.6H7M7 9.6H12.2C13.9 9.6 15 10.8 15 12.8C15 14.8 13.9 16 12.2 16H7M8.8 2.6V4M11 2.6V4M8.8 16V17.4M11 16V17.4", sp500: "M4 13.6L8 9.6L10.6 12.2L16 6.8M12.4 6.6H16.2V10.4" };
const INGOTS = "M7.6 5.6H12.4L14.4 9.2H5.6ZM5.6 10.4H14.4L16.4 14.4H3.6Z";
const coin = (key, s) => Canvas(M.size(s), { viewport: [20, 20] }, d => {   // the Studio's asset coin: its tones, a ring, a white sign
  d.drawCircle({ brush: Brush.linearGradient(COIN[key]), radius: 10, center: Offset(10, 10) });
  d.drawCircle({ color: Color(0x73FFFFFF), radius: 8.4, center: Offset(10, 10), style: Stroke({ width: 0.7 }) });
  if (GLYPH[key]) d.drawPath({ path: Path(GLYPH[key]), color: Color.White, style: Stroke({ width: 1.7, cap: StrokeCap.Round }) });
  else d.drawPath({ path: Path(INGOTS), color: Color.White });
});
const irfCoin = (P, s) => Box(M.size(s).background(P.coin[0], CircleShape), { contentAlignment: Alignment.Center }, markNode(Math.round(s * 0.64), P.coin[1], P.coin[2]));
// SYSTEM.
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const disc = (P, icon, says, onClick, size = 36) => FilledIconButton(M.size(size), { onClick, colors: IconButtonDefaults.filledIconButtonColors({ containerColor: P.glass, contentColor: P.ink }) }, Icon(icon, M.size(20), { bold: true, contentDescription: says }));
const fits = (room, pitch, ctx) => Math.max(1, Math.floor(room / (pitch * Math.min(ctx.fontScale, 1.2)) + (ctx.fontScale > 1 ? 0.15 : 0)));
const FMT = new Map(), nf = (locale, d) => { const key = locale + d; if (!FMT.has(key)) FMT.set(key, new Intl.NumberFormat(locale, { minimumFractionDigits: d, maximumFractionDigits: d })); return FMT.get(key); };
const pctOf = (locale, p, d) => { const s = Math.sign(+(p * 100).toFixed(d)); return { s, text: ["−", "", "+"][s + 1] + nf(locale, d).format(Math.abs(p * 100)) + "%" }; };
const tw = (text, size, heavy = 1) => [...String(text)].reduce((w, c) => w + (/\p{Nd}/u.test(c) ? 0.6 : /[.,'\s]/.test(c) ? 0.3 : /[A-ZİƏ&$%₼−+]/.test(c) ? 0.72 : 0.56), 0) * size * heavy;
const caps = t => tw(t.toUpperCase(), 13, 1.05) + 1.5 * [...t].length;   // a tracked capital eyebrow at 13
const ago = ms => (ms < 5400000 ? Math.max(1, Math.round(ms / 60000)) + " min ago" : ms < 172800000 ? Math.round(ms / 3600000) + " h ago" : Math.round(ms / 86400000) + " d ago");
const parseUnits = text => {   // "1250", "1,250.5", "1.250,5", "1 250" -> a number, else NaN (\s also takes the no-break spaces)
  const found = String(text ?? "").match(/\d[\d\s.,']*/);
  if (!found) return NaN;
  let s = found[0].replace(/[\s']/g, "").replace(/[.,]+$/, "");
  const dot = s.lastIndexOf("."), comma = s.lastIndexOf(",");
  if (dot >= 0 && comma >= 0) s = dot > comma ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  else if (comma >= 0) s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, "");
  return Number(s);
};

widget = {
  initialState: { irf: null, markets: [], at: 0, units: null, failed: 0 },
  settings: { ground: { title: "Background", type: "list", choices: ["İRF green", "Phone color"], default: "İRF green" } },
  refreshMinutes: 15,
  leftOut: { wide: ["refresh"] },
  async load(ctx) {   // 1 call: the İRF site's public snapshot (fund-wide figures and market quotes only)
    const r = await fetch(API);
    if (!r.ok) throw new Error("İRF site answered " + r.status);
    const d = await r.json(), f = d && d.irf, ok = v => typeof v === "number" && Number.isFinite(v);
    const irf = f && ok(f.price) && f.price > 0 ? { price: f.price, pct: ok(f.changePct) ? f.changePct : null, closes: Array.isArray(f.closes) ? f.closes.filter(v => ok(v) && v > 0).slice(-30) : [] } : null;
    const markets = (Array.isArray(d && d.markets) ? d.markets : [])
      .filter((m, i, all) => m && typeof m.key === "string" && Object.hasOwn(NAMES, m.key) && ok(m.price) && m.price > 0 && all.findIndex(x => x && x.key === m.key) === i)
      .map(m => ({ key: m.key, price: m.price, pct: ok(m.changePct) ? m.changePct : null }));
    if (!irf && !markets.length) throw new Error("no prices in the answer");
    if (irf) ctx.state.irf = irf;
    if (markets.length) ctx.state.markets = markets;
    ctx.state.at = ctx.now;
  },
  actions: {
    async refresh(ctx) { try { await widget.load(ctx); ctx.state.failed = 0; } catch (e) { ctx.state.failed = (ctx.state.failed || 0) + 1; } },   // an action never throws
    units(ctx, a) {   // the typed unit count; 0 clears it
      const n = parseUnits(a && a.text);
      if (!(n >= 0 && n < 1e9)) throw new Error("Type your unit count as a number, like 1250");
      ctx.state.units = n > 0 ? Math.round(n * 10000) / 10000 : null;
    },
  },
  render(ctx) {
    const E = 16, W = ctx.width, H = ctx.height, IW = W - 2 * E, IH = H - 2 * E, f = ctx.size, st = ctx.state, L = ctx.locale, irf = st.irf;
    const P = settingsOf(ctx).ground === "Phone color" ? PHONE : GREEN;   // the ground that the settings pick
    const late = st.at > 0 && ctx.now - st.at > 1800000, fs = Math.min(ctx.fontScale, 1.2), m0 = Math.min(W, H);
    // The poster: the ground, a giant faint cross off the top end corner, then the words.
    const S = m0 * (W / H > 1.6 ? 1.25 : 1.12), wm = Canvas(M.size(W, H), d => d.drawPath({ path: Path(bars([...DEEP, ...BRIGHT], W - m0 * 0.02 - S / 2, m0 * 0.18 - S / 2, S / 210)), color: P.ghost }));
    const root = node => MaterialTheme({ colorScheme: { primary: P.line } }, Surface({ color: P.ground, contentColor: P.ink }, Box(M.fillMaxSize(), wm, node)));
    const tint = s => (s > 0 ? P.up : s < 0 ? P.down : P.soft);
    const unitsSay = st.units == null ? "Add your units" : "Change your units";
    // The lockup: the İRF cross and the wordmark, as on every poster; Refresh at the top end. Narrow cells keep "İRF" alone.
    const F = ctx.fontScale, fw = (t, s, h) => tw(t, s, h) * F;
    const lockup = room => { const t = [["İSMAYIL RİFAH FONDU", 15], ["İSMAYIL RİFAH FONDU", 13], ["İRF", 17], ["İRF", 15]].find(([w, s]) => fw(w, s, 1.12) + 0.5 * w.length + (w === "İRF" && room < 90 ? 0 : 32) <= room) ?? ["İRF", 15];
      return Row(M.weight(1), { horizontalArrangement: gap(8), verticalAlignment: middle }, t[0] === "İRF" && room < 90 ? null : markNode(24, ...P.cross), say(t[0], t[1], Black, P.ink, M, { letterSpacing: 0.5 })); };
    const header = (d = 36) => Row(M.fillMaxWidth(), { horizontalArrangement: gap(8), verticalAlignment: middle }, lockup(IW - d - 8), disc(P, "arrowClockwise", "Refresh", action("refresh"), d));
    const eyebrow = (room, words, color = P.soft) => { const w = words.find(t => caps(t) * F <= room); return w ? say(w.toUpperCase(), 13, SemiBold, color, M, { letterSpacing: 1.5 }) : null; };
    // The figure: the unit price in Black, in the ground's figure ink, the manat sign stepped down beside it; it opens the dashboard.
    const price = irf ? nf(L, 2).format(irf.price) : "";
    const heroSize = (room, most, high) => Math.max(20, Math.min(most, high / 1.2, (room - 26) / ([...price].reduce((w, c) => w + (/\p{Nd}/u.test(c) ? 0.66 : 0.32), 0) + 0.3)));
    const hero = (s, m = M.fillMaxWidth()) => (irf ? Row(m.heightIn({ min: 32 }).clickable(openUrl(PORTAL)), { horizontalArrangement: gap(6), verticalAlignment: Alignment.Bottom },
      Text(price, M.weight(1, false), { ...P.figure, fontSize: s, fontWeight: Black, letterSpacing: -1, maxLines: 1, fontFeatureSettings: "tnum", autoSize: TextAutoSize.StepBased({ minFontSize: 17, maxFontSize: s }) }),
      say("₼", s >= 40 ? 28 : 20, Bold, P.soft, M.padding({ bottom: s * 0.12 })))
      : say(ctx.loadError || st.failed ? "No prices now" : "Getting prices", 20, Bold, P.ink, M, { maxLines: 2 }));
    const heroH = s => (irf ? Math.max(32, 1.2 * s) : 48);
    const ch = irf && irf.pct != null ? pctOf(L, irf.pct, 2) : null, meta = late ? ago(ctx.now - st.at) : "today", chW = ch ? fw(ch.text, 15, 1.05) : 0;
    const change = (room, cs = 15, withMeta = true) => (!irf ? null : !ch ? say(late ? meta : "No close yet", cs, Normal, P.soft)
      : say(ch.text + (withMeta && chW + fw(" " + meta, cs) <= room ? " " + meta : ""), cs, Bold, tint(ch.s), M, { fontFeatureSettings: "tnum" }));
    // Your stake: the typed unit count times the live price. Its row or tile is the control that takes the count.
    const stake = st.units != null && irf ? st.units * irf.price : null;
    const stakeText = st.units == null ? "Add units" : stake == null ? "No price yet" : nf(L, stake >= 10000 ? 0 : 2).format(stake) + " ₼";
    const editIcon = Icon(st.units == null ? "add" : "edit", M.size(20), { tint: P.ink, contentDescription: unitsSay });
    const stakeTile = (m, room) => Column(m.heightIn({ min: 62 }).clip(RoundedCornerShape(16)).background(P.glass).border(1, P.glassLine, RoundedCornerShape(16)).clickable(action("units")).padding({ horizontal: 12, vertical: 10 }),
      { verticalArrangement: gap(4) }, Row(M.fillMaxWidth(), { horizontalArrangement: gap(8), verticalAlignment: middle }, irfCoin(P, 20), Box(M.weight(1), eyebrow(room - 82, ["Your stake", "Stake"], P.ink)), editIcon),
      say(stakeText, 17, Black, stake == null && st.units != null ? P.soft : P.ink, M, { fontFeatureSettings: "tnum" }));
    // The rows: your stake (where the head has no room for it), then the markets: lead coin, name, value, then the move (or the edit sign) in one column.
    // One line where they fit, else two, else three; "$", the second decimal, the long name and the coin give way first.
    const marks = st.markets.filter(m => Object.hasOwn(NAMES, m.key)).map(m => ({ key: m.key, names: NAMES[m.key], value: nf(L, m.price >= 1000 ? 0 : 2).format(m.price), usd: !!USD[m.key], pct: m.pct }));
    const rowsOf = withStake => [...(withStake ? [{ key: "stake", stake: true, names: ["Your stake", "Stake"], value: stakeText, pct: null }] : []), ...marks];
    const measure = (rows, rs, sh) => ({ wn: Math.max(0, ...rows.map(e => fw(e.names[sh], rs, 1.04))), wv: u => Math.max(0, ...rows.map(e => fw((u && e.usd ? "$" : "") + e.value, rs, e.stake ? 1.12 : 1.08))),
      wp: d => Math.max(0, ...rows.map(e => (e.stake ? 20 : e.pct == null ? 0 : fw(pctOf(L, e.pct, d).text, 13, 1.05) + 2))) });
    const plan = (rows, rw, room, sizes) => {   // the first layout that shows every row whole, else the first that fits the width
      let first = null;
      for (const rs of sizes) for (const sh of [0, 1]) for (const cs of [rs > 13 ? 24 : 20, 0]) for (const lines of [1, 2]) {
        const { wn, wv, wp } = measure(rows, rs, sh), room0 = rw - (cs ? cs + 10 : 0);
        let p = null;
        if (lines === 1) { for (const [u, d] of [[1, 2], [0, 2], [0, 1]]) if (wn + wv(u) + wp(d) + 24 <= room0) { p = { u, d, vw: wv(u) }; break; } }
        else for (const d of [2, 1]) if (wn + wp(d) + 8 <= room0 && wv(0) + 2 <= room0) { const u = wv(1) + 2 <= room0 ? 1 : 0; p = { u, d, vw: wv(u) }; break; }
        if (!p) continue;
        const out = { ...p, rs, cs, lines, sh, wp: wp(p.d), pitch: lines === 1 ? (rs > 13 ? 36 : 32) : rs > 13 ? 52 : 44 };
        if (rows.length * out.pitch * fs <= room) return { ...out, whole: true };
        first = first || out;
      }
      return first || { u: 0, d: 1, vw: 0, rs: 13, cs: 0, lines: 3, sh: 1, wp: 20, pitch: 60 };
    };
    const rowNode = (e, p, k, last) => {
      const c = e.pct == null ? null : pctOf(L, e.pct, p.d), name = e.names[p.sh];
      const tail = e.stake ? editIcon : c ? say(c.text, 13, Bold, tint(c.s), M, { fontFeatureSettings: "tnum" }) : null;
      const val = say((p.u && e.usd ? "$" : "") + e.value, p.rs, e.stake ? Black : Bold, e.stake && stake == null && st.units != null ? P.soft : P.ink, M, { fontFeatureSettings: "tnum" });
      const body = p.lines === 1 ? Row(M.weight(1), { horizontalArrangement: gap(8), verticalAlignment: middle }, say(name, p.rs, SemiBold, P.ink, M.weight(1)),
          Box(M.width(p.vw), { contentAlignment: Alignment.CenterEnd }, val), Box(M.width(p.wp), { contentAlignment: Alignment.CenterEnd }, tail))
        : p.lines === 2 ? Column(M.weight(1), { verticalArrangement: gap(p.rs > 13 ? 6 : 4) }, Row(M.fillMaxWidth(), { horizontalArrangement: gap(8), verticalAlignment: middle }, say(name, p.rs, SemiBold, P.ink, M.weight(1)), tail), val)
        : Column(M.weight(1), { verticalArrangement: gap(4) }, say(name, p.rs, SemiBold, P.ink), val, tail);
      const m = M.fillMaxWidth().fillParentMaxHeight(1 / k);
      return Column(e.stake ? m.clickable(action("units")) : m, Row(M.weight(1).fillMaxWidth(), { horizontalArrangement: gap(10), verticalAlignment: middle }, p.cs ? (e.stake ? irfCoin(P, p.cs) : coin(e.key, p.cs)) : null, body),
        last ? null : HorizontalDivider({ thickness: 1, color: P.hair }));
    };
    const list = (m, room, rows, p) => {
      if (!rows.length) return Row(m, { horizontalArrangement: gap(10), verticalAlignment: middle }, ...["gold", "btc", "sp500", "silver"].map(k => coin(k, 20)));
      const k = Math.min(rows.length, fits(room, p.pitch, ctx));
      return Column(m, LazyColumn(M.fillMaxSize(), itemsIndexed(rows, { key: (i, e) => e.key }, (i, e) => rowNode(e, p, k, i === rows.length - 1))));
    };
    const rowsList = (m, room, rw, sizes, withStake) => { const rows = rowsOf(withStake); return list(m, room, rows, plan(rows, rw, room, sizes)); };
    // The stake on its own line (the wide head): the İRF coin, the value over its name, the edit sign.
    const stakeLine = (m, room) => Row(m.clickable(action("units")), { horizontalArrangement: gap(10), verticalAlignment: middle }, room >= 130 ? irfCoin(P, 20) : null,
      Column(M.weight(1), { verticalArrangement: gap(4) }, say(stakeText, 13, Black, stake == null && st.units != null ? P.soft : P.ink, M, { fontFeatureSettings: "tnum" }), say(fw("Your stake", 13) + 60 <= room ? "Your stake" : "Stake", 13, Normal, P.soft)), editIcon);
    // The fund's line: the last 30 recorded closes and the live price.
    const data = irf ? [...irf.closes, irf.price] : [], hasLine = data.length > 2;
    const curve = m => Chart(m.semantics({ contentDescription: "İRF unit price, last 30 days" }), { type: "line", data, color: P.line, lineWidth: 3, xAxis: false, yAxis: false, fill: { from: 0.3, to: 0 }, mark: { at: -1, dot: 9 } });
    // Low or narrow cells: the lockup, the figure and its move, then your stake and the markets in one list.
    const compact = () => {
      const d = IH < 140 ? 32 : 36, inline = IW - chW - 12 >= 140 && IH < 230;
      const s = inline ? heroSize(IW - chW - 12, 34, 44) : heroSize(IW, 34, Math.max(28, IH - d - 26 - 120)), head = inline ? d + 4 + heroH(s) + 4 : d + 2 + heroH(s) + 2 + 20 + 2;
      return root(Column(M.fillMaxSize().padding(E), header(d), Spacer(M.height(inline ? 4 : 2)),
        inline ? Row(M.fillMaxWidth(), { horizontalArrangement: gap(12), verticalAlignment: middle }, hero(s, M.weight(1, false)), change(0, 15, false)) : hero(s), inline ? null : change(IW), Spacer(M.height(inline ? 4 : 2)),
        rowsList(M.weight(1).fillMaxWidth(), IH - head, IW, [13], true)));
    };

    if (f === "small") {
      const brow = IH >= 165, s = heroSize(IW, 48, IH - 32 - 2 - (brow ? 18 : 0) - 26 - 40), head = 32 + 2 + (brow ? 18 : 0) + heroH(s) + 2 + 20 + 4;
      if (IH - head < 38) return compact();
      return root(Column(M.fillMaxSize().padding(E), header(32), Spacer(M.height(2)), brow ? eyebrow(IW, ["Unit price", "Price"]) : null, hero(s), Spacer(M.height(2)), change(IW), Spacer(M.height(4)),
        rowsList(M.weight(1).fillMaxWidth(), IH - head, IW, [13], true)));
    }
    if (f === "wide" && H < 160) {   // a phone on its side: 1 row
      const V = H < 100 ? 6 : H < 130 ? 8 : 12, inner = H - 2 * V, markW = IW >= 300 ? 40 : 0, heroRoom = Math.min(200, IW - markW - 56 - chW - 8);
      const s = heroSize(heroRoom, 34, inner - 20), headW = irf ? heroRoom + 8 + chW : 140, lw = Math.min(280, IW - markW - headW - 12 - 92), withList = lw >= 150;
      const head = Column(M.weight(1), { verticalArrangement: gap(2) }, eyebrow(headW, ["İRF unit price", "İRF price", "İRF"]), Row({ horizontalArrangement: gap(8), verticalAlignment: middle }, hero(s, M.weight(1, false)), change(0, 15, false)));
      return root(Row(M.fillMaxSize().padding({ horizontal: E, vertical: V }), { horizontalArrangement: gap(12), verticalAlignment: middle }, markW ? markNode(28, ...P.cross) : null, head,
        withList ? rowsList(M.width(lw).fillMaxHeight(), inner, lw, [13], true) : disc(P, st.units == null ? "add" : "edit", unitsSay, action("units")), withList ? disc(P, "arrowClockwise", "Refresh", action("refresh")) : null));
    }
    const mrows = rowsOf(false);
    if (f === "wide") {   // under the lockup: the fund on the start side, the four markets whole on the end side
      const body = IH - 44, { wn, wv, wp } = measure(mrows, 13, 0), rightW = Math.min(Math.max((IW - 16) / 2, 30 + wn + wv(0) + wp(1) + 24), IW - 140), leftW = IW - 16 - rightW;
      const s = heroSize(leftW, 48, body - 18 - 2 - 20 - 6 - 42), leftH = 18 + heroH(s) + 2 + 20 + 6 + 42, p = plan(mrows, rightW, body, [13]);
      if (leftH > body || !p.whole) return compact();
      return root(Column(M.fillMaxSize().padding(E), header(), Spacer(M.height(8)),
        Row(M.weight(1).fillMaxWidth(), { horizontalArrangement: gap(16) },
          Column(M.width(leftW).fillMaxHeight(), eyebrow(leftW, ["Unit price", "Price"]), hero(s), Spacer(M.height(2)), change(leftW), Spacer(M.weight(1)), stakeLine(M.fillMaxWidth().heightIn({ min: 36 }), leftW)),
          list(M.weight(1).fillMaxHeight(), body, mrows, p))));
    }
    // Tall and large: the lockup, the figure, your stake, the fund's line, then the rows.
    const big = f === "large", tileW = Math.round(Math.min(200, Math.max(150, IW * 0.42))), side = big && IW - tileW - 12 >= 150, tile = side || IW >= 150;
    const q = plan(mrows, IW, Infinity, big ? [15, 13] : [13]), rowsNeed = Math.max(1, mrows.length) * q.pitch * fs, stakeNeed = side ? 0 : 8 + (tile ? 62 : 42);
    const heroW = side ? IW - tileW - 12 : IW, rest = IH - 12 - rowsNeed - 44 - 22 - stakeNeed - (big ? 86 : 0);
    const brow = rest - 18 >= 34, s = heroSize(heroW, 48, brow ? rest - 18 : rest);
    if (!q.whole || q.lines > 2 || heroH(s) > (brow ? rest - 18 : rest) + 4) return compact();
    const headH = 44 + (side ? Math.max((brow ? 18 : 0) + heroH(s) + 22, 62) : (brow ? 18 : 0) + heroH(s) + 22 + stakeNeed), left = IH - headH - 12;
    const line = hasLine && left - rowsNeed - (big ? 26 : 16) >= 48;
    const figure = room => [brow ? eyebrow(room, ["Unit price", "Price"]) : null, hero(s), Spacer(M.height(2)), change(room)];
    const head = side ? Row(M.fillMaxWidth(), { horizontalArrangement: gap(12), verticalAlignment: Alignment.Bottom }, Column(M.weight(1), ...figure(heroW)), stakeTile(M.width(tileW), tileW))
      : Column(M.fillMaxWidth(), ...figure(IW), Spacer(M.height(8)), tile ? stakeTile(M.fillMaxWidth(), IW) : stakeLine(M.fillMaxWidth().heightIn({ min: 42 }), IW));
    return root(Column(M.fillMaxSize().padding(E), header(), Spacer(M.height(8)), head,
      line ? Column(M.weight(1).fillMaxWidth().padding({ top: 12, bottom: 8 }), { verticalArrangement: gap(4) }, big ? eyebrow(IW, ["Last 30 days"]) : null, curve(M.weight(1).fillMaxWidth())) : Spacer(M.height(12)),
      list(line ? M.height(rowsNeed).fillMaxWidth() : M.weight(1).fillMaxWidth(), line ? rowsNeed : left, mrows, q)));
  },
};
