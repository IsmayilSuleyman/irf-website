// İRF Snapshot: the İRF unit price on tiles, today's move, your stake, and gold, Bitcoin, the S&P 500 and silver.
const M = Modifier, { Normal, Medium, SemiBold, Bold } = FontWeight, middle = Alignment.CenterVertically, gap = Arrangement.spacedBy;
const HOST = "https://ismayilrifahfondu-six.vercel.app", API = HOST + "/api/widget", PORTAL = HOST + "/dashboard";
const NAMES = { gold: ["Gold", "Gold"], btc: ["Bitcoin", "BTC"], sp500: ["S&P 500", "S&P"], silver: ["Silver", "Silver"] }, USD = { gold: true, btc: true, silver: true };
const K = { ground: ColorProvider("#24262B", "#24262B"), ink: ColorProvider("#FFFFFF", "#FFFFFF"), soft: ColorProvider("#C3C4C5", "#C3C4C5"), muted: ColorProvider("#A3A4A6", "#A3A4A6"), accent: ColorProvider("#FFC24D", "#FFC24D"), onAccent: ColorProvider("#24262B", "#24262B"), track: ColorProvider("#494B4F", "#494B4F"), paper: ColorProvider("#FFFFFF", "#EDEDED"), onMate: ColorProvider("#24262B", "#24262B") };   // graphite
const UP = ColorProvider("#86DDA6", "#86DDA6"), DOWN = ColorProvider("#FFA192", "#FFA192");
// SYSTEM. K: the colors. E = edge(ctx).
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const label = (K, text, icon, m = M) => Row(m, { verticalAlignment: Alignment.CenterVertically, horizontalArrangement: Arrangement.spacedBy(6) }, icon ? Icon(icon, M.size(20), { tint: K.ink }) : null, say(text, 15, FontWeight.Normal, K.soft));
const disc = (icon, says, onClick, fill, ink, m = M, size = 40, enabled = true) => FilledIconButton(m.size(size), { onClick, enabled, colors: IconButtonDefaults.filledIconButtonColors({ containerColor: fill, contentColor: ink }) }, Icon(icon, M.size(20), { bold: true, contentDescription: says }));
const fits = (room, pitch, ctx) => Math.max(1, Math.floor(room / (pitch * Math.min(ctx.fontScale, 1.2)) + (ctx.fontScale > 1 ? 0.15 : 0)));   // how many rows show whole in about this room
const digits = (K, text, size = 34) => CompositionLocalProvider(LocalLayoutDirection.provides(LayoutDirection.Ltr), Row(M.semantics({ contentDescription: String(text) }), { horizontalArrangement: Arrangement.spacedBy(3), verticalAlignment: Alignment.CenterVertically }, [...String(text)].map(c => (/\p{Nd}/u.test(c) ? Box(M.sizeIn({ minWidth: size * 0.9, minHeight: size * 1.4 }).background(K.paper, RoundedCornerShape(8)), { contentAlignment: Alignment.Center }, say(c, size, FontWeight.Bold, K.onMate)) : say(c, size, FontWeight.Bold, K.ink)))));
// NUMBERS. Each format is made once; tw() is a line's width in dp, a little over.
const FMT = new Map(), nf = (locale, d) => { const key = locale + d; if (!FMT.has(key)) FMT.set(key, new Intl.NumberFormat(locale, { minimumFractionDigits: d, maximumFractionDigits: d })); return FMT.get(key); };
const pctOf = (locale, p, d) => { const s = Math.sign(+(p * 100).toFixed(d)); return { s, text: ["−", "", "+"][s + 1] + nf(locale, d).format(Math.abs(p * 100)) + "%" }; };
const tw = (text, size) => [...String(text)].reduce((w, c) => w + (/\p{Nd}/u.test(c) ? 0.6 : /[.,'\s]/.test(c) ? 0.3 : /[A-ZİƏ&$%₼−+]/.test(c) ? 0.72 : 0.56), 0) * size;
const tilesW = (text, s) => [...String(text)].reduce((w, c) => w + (/\p{Nd}/u.test(c) ? 0.9 * s : 0.35 * s) + 3, -3);
const ago = ms => (ms < 5400000 ? Math.max(1, Math.round(ms / 60000)) + " min ago" : ms < 172800000 ? Math.round(ms / 3600000) + " h ago" : Math.round(ms / 86400000) + " d ago");
const parseUnits = text => {   // "1250", "1,250.5", "1.250,5", "1 250" -> a number, else NaN
  const found = String(text ?? "").match(/\d[\d\s.,'  ]*/);
  if (!found) return NaN;
  let s = found[0].replace(/[\s'  ]/g, "").replace(/[.,]+$/, "");
  const dot = s.lastIndexOf("."), comma = s.lastIndexOf(",");
  if (dot >= 0 && comma >= 0) s = dot > comma ? s.replace(/,/g, "") : s.replace(/\./g, "").replace(",", ".");
  else if (comma >= 0) s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, "");
  return Number(s);
};

widget = {
  initialState: { irf: null, markets: [], at: 0, units: null, failed: 0 },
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
    const E = edge(ctx), W = ctx.width, H = ctx.height, IW = W - 2 * E, IH = H - 2 * E, f = ctx.size, st = ctx.state, L = ctx.locale, irf = st.irf;
    const late = st.at > 0 && ctx.now - st.at > 1800000, fs = Math.min(ctx.fontScale, 1.2);
    const root = x => MaterialTheme({ colorScheme: { primary: K.accent, onPrimary: K.onAccent } }, Surface({ color: K.ground, contentColor: K.ink }, x));
    const tint = s => (s > 0 ? UP : s < 0 ? DOWN : K.soft);
    const refresh = (d = 36) => disc("arrowClockwise", "Refresh", action("refresh"), K.track, K.ink, M, d);
    const name = room => ["İRF unit price", "İRF price", "İRF"].find(t => tw(t, 15) <= room) ?? "İRF";
    const top = (room, d = 36) => Row(M.fillMaxWidth(), { horizontalArrangement: gap(8), verticalAlignment: middle }, label(K, name(room - d - 8), null, M.weight(1)), refresh(d));
    // The hero: the unit price on tiles, the manat sign beside it where it fits; it opens the dashboard.
    const price = irf ? nf(L, 2).format(irf.price) : "";
    const fit = (room, most, high) => {
      for (const s of [48, 34, 28, 20, 17]) if (s <= most && 1.4 * s <= high) { if (tilesW(price, s) + 4 + 0.72 * s <= room) return { s, cur: true }; if (s >= 28 && tilesW(price, s) <= room) return { s, cur: false }; }
      return { s: 17, cur: tilesW(price, 17) + 16 <= room };
    };
    const hero = (h, lines = 2) => (irf ? Box(M.heightIn({ min: 32 }).clickable(openUrl(PORTAL)), { contentAlignment: Alignment.CenterStart }, Row({ horizontalArrangement: gap(4), verticalAlignment: middle }, digits(K, price, h.s), h.cur ? say("₼", h.s, Bold, K.soft) : null))
      : say(ctx.loadError || st.failed ? "No prices now" : "Getting prices", 20, Bold, K.ink, M, { maxLines: lines }));
    const heroH = h => (irf ? Math.max(32, 1.4 * h.s) : 48);
    // Today's move of the unit price: its sign and color, then "today" or the data's age.
    const ch = irf && irf.pct != null ? pctOf(L, irf.pct, 2) : null, meta = late ? ago(ctx.now - st.at) : "today", chW = ch ? tw(ch.text, 15) : 0;
    const change = (room, cs = 15, withMeta = true) => (!irf ? null : !ch ? say(late ? meta : "No close yet", cs, Normal, K.soft) : Row({ horizontalArrangement: gap(6), verticalAlignment: middle },
      say(ch.text, cs, Medium, tint(ch.s), M, { fontFeatureSettings: "tnum" }),
      withMeta && chW + 6 + tw(meta, cs) <= room ? say(meta, cs, Normal, K.soft) : null));
    // Your stake: the typed unit count times the live price. Its row is the control that takes the count.
    const stake = st.units != null && irf ? st.units * irf.price : null;
    const stakeText = st.units == null ? "Add units" : stake == null ? "No price yet" : nf(L, stake >= 10000 ? 0 : 2).format(stake) + " ₼";
    const word = (room, rs) => (tw("Your stake", rs) + 28 <= room ? "Your stake" : "Stake");
    const stakeOne = (room, rs) => tw(word(room, rs), rs) + 8 + tw(stakeText, rs) + 28 <= room;
    const stakeH = (room, rs) => (stakeOne(room, rs) ? 36 : rs > 13 ? 44 : 40);
    const stakeRow = (m, room, rs, end = false) => {
      const value = say(stakeText, rs, SemiBold, stake == null && st.units != null ? K.soft : K.ink, M, { fontFeatureSettings: "tnum" }), what = say(word(room, rs), rs, Normal, K.soft);
      return Row(m.clickable(action("units")), { horizontalArrangement: gap(8), verticalAlignment: middle },
        stakeOne(room, rs) && !end ? Row(M.weight(1), { horizontalArrangement: gap(8), verticalAlignment: middle }, what, value)
          : Column(M.weight(1), { verticalArrangement: gap(rs > 13 ? 6 : 4), horizontalAlignment: end ? Alignment.End : Alignment.Start }, value, what),
        Icon(st.units == null ? "add" : "edit", M.size(20), { tint: K.soft, contentDescription: st.units == null ? "Add your units" : "Change your units" }));
    };
    // The market rows: one line where they fit, else two; full names first, "$" and the second decimal go before them.
    const marks = st.markets.filter(m => Object.hasOwn(NAMES, m.key)).map(m => ({ key: m.key, names: NAMES[m.key], value: nf(L, m.price >= 1000 ? 0 : 2).format(m.price), usd: !!USD[m.key], pct: m.pct }));
    const measure = (rs, sh) => ({ wn: Math.max(0, ...marks.map(e => tw(e.names[sh], rs))), wv: u => Math.max(0, ...marks.map(e => tw((u && e.usd ? "$" : "") + e.value, rs))),
      wp: d => Math.max(0, ...marks.map(e => (e.pct == null ? 0 : tw(pctOf(L, e.pct, d).text, rs) + 2))) });
    const plan = (rw, room, sizes, extra = 0) => {   // the first layout that shows every row whole, else the first that fits the width
      let first = null;
      for (const rs of sizes) for (const [lines, sh] of [[1, 0], [2, 0], [1, 1], [2, 1]]) {
        const { wn, wv, wp } = measure(rs, sh);
        let p = null;
        if (lines === 1) { for (const [u, d] of [[1, 2], [0, 2], [0, 1]]) if (wn + wv(u) + wp(d) + 20 <= rw) { p = { u, d }; break; } }
        else for (const d of [2, 1]) if (wn + wp(d) + 12 <= rw && wv(0) + 4 <= rw) { p = { u: wv(1) + 4 <= rw ? 1 : 0, d }; break; }
        if (!p) continue;
        const out = { ...p, rs, lines, sh, wp: wp(p.d), pitch: lines === 1 ? (rs > 13 ? 36 : 28) : rs > 13 ? 50 : 40 };
        if ((marks.length + extra) * out.pitch * fs <= room) return { ...out, whole: true };
        first = first || out;
      }
      return first;   // null: no layout fits this width
    };
    const narrow = { u: 0, d: 1, rs: 13, lines: 2, sh: 1, wp: 40, pitch: 40 };
    const marketRow = (e, p, k) => {
      const c = e.pct == null ? null : pctOf(L, e.pct, p.d), rs = p.rs;
      const mv = c && Box(M.width(p.wp), { contentAlignment: Alignment.CenterEnd }, say(c.text, rs, Medium, tint(c.s), M, { fontFeatureSettings: "tnum" }));
      const nm = say(e.names[p.sh], rs, SemiBold, K.ink, M.weight(1)), val = say((p.u && e.usd ? "$" : "") + e.value, rs, SemiBold, K.ink, M, { fontFeatureSettings: "tnum" });
      const m = M.fillMaxWidth().fillParentMaxHeight(1 / k);
      return p.lines === 1 ? Row(m, { horizontalArrangement: gap(8), verticalAlignment: middle }, nm, val, mv)
        : Column(m, { verticalArrangement: gap(rs > 13 ? 6 : 4, Alignment.CenterVertically) }, Row(M.fillMaxWidth(), { horizontalArrangement: gap(8), verticalAlignment: middle }, nm, mv), val);
    };
    const list = (m, room, rw, sizes, withStake) => {   // withStake: your stake leads the rows (where the head has no room for it)
      if (!marks.length && !withStake) return Row(m, { horizontalArrangement: gap(8), verticalAlignment: middle }, Icon("chartLine", M.size(20), { tint: K.soft }), say("Gold, Bitcoin, S&P 500, silver", 13, Normal, K.soft, M.weight(1), { maxLines: 2 }));
      const p = plan(rw, room, sizes, withStake ? 1 : 0) || narrow, pitch = withStake ? Math.max(p.pitch, stakeH(rw, p.rs)) : p.pitch;
      const rows = [...(withStake ? [{ key: "stake" }] : []), ...marks], k = Math.min(rows.length, fits(room, pitch, ctx));
      return Column(m, LazyColumn(M.fillMaxSize(), items(rows, { key: e => e.key }, e => (e.key === "stake" ? stakeRow(M.fillMaxWidth().fillParentMaxHeight(1 / k), rw, p.rs) : marketRow(e, p, k)))));
    };
    // The line of the last 30 recorded closes and the live price.
    const data = irf ? [...irf.closes, irf.price] : [], hasLine = data.length > 2;
    const curve = m => Chart(m.semantics({ contentDescription: "İRF unit price, last 30 days" }), { type: "line", data, color: K.accent, lineWidth: 2.5, xAxis: false, yAxis: false, fill: { from: 0.25, to: 0 }, mark: { at: -1, dot: 8 } });

    if (f === "small") {   // the move under the hero, or beside it where the cell is low
      const h = fit(IW, 28, IH - 96), head = 32 + 2 + heroH(h) + 2 + 20 + 4;
      if (IH - head >= 36) return root(Column(M.fillMaxSize().padding(E), top(IW, 32), Spacer(M.height(2)), hero(h), Spacer(M.height(2)), change(IW), Spacer(M.height(4)),
        list(M.weight(1).fillMaxWidth(), IH - head, IW, [13], true)));
      const hi = fit(IW - chW - 12, 28, IH - 76), low = 32 + 4 + heroH(hi) + 4;
      return root(Column(M.fillMaxSize().padding(E), top(IW, 32), Spacer(M.height(4)), Row({ horizontalArrangement: gap(12), verticalAlignment: middle }, hero(hi, 1), change(0, 15, false)), Spacer(M.height(4)),
        list(M.weight(1).fillMaxWidth(), IH - low, IW, [13], true)));
    }
    if (f === "wide" && H < 160) {   // a phone on its side: 1 row
      const V = H < 100 ? 6 : H < 130 ? 8 : 12, inner = H - 2 * V, h = fit(IW * 0.45, 28, inner - 22);
      const cs = ch && tilesW(price, h.s) + 0.72 * h.s + 12 + chW <= IW * 0.55 ? 15 : 13;
      const headW = irf ? tilesW(price, h.s) + (h.cur ? 4 + 0.72 * h.s : 0) + 8 + (ch ? tw(ch.text, cs) + 24 : 0) : 130;
      const lw = Math.min(280, IW - headW - 12 - 48), withList = lw >= 140;
      const head = Column(M.weight(1), { verticalArrangement: gap(2) }, label(K, name(headW)), Row({ horizontalArrangement: gap(8), verticalAlignment: middle }, hero(h, 1), change(0, cs, false)));
      return root(Row(M.fillMaxSize().padding({ horizontal: E, vertical: V }), { horizontalArrangement: gap(12), verticalAlignment: middle }, head,
        withList ? list(M.width(lw).fillMaxHeight(), inner, lw, [13], true) : disc(st.units == null ? "add" : "edit", st.units == null ? "Add your units" : "Change your units", action("units"), K.track, K.ink, M, 36),
        withList ? refresh() : null));
    }
    if (f === "wide") {   // under the title row: the fund on the start side, the four markets whole on the end side; stacked where that has no room
      const body = IH - 44, { wn, wv, wp } = measure(13, 0), rightW = Math.min(Math.max((IW - 16) / 2, wn + wv(0) + wp(2) + 16), IW - 136), leftW = IW - 16 - rightW;
      const sH = stakeH(leftW, 15), h = fit(leftW, 34, body - 4 - 20 - 6 - sH), leftH = heroH(h) + 4 + 20 + 6 + sH;
      if (leftH <= body && plan(rightW, body, [13])?.whole) return root(Column(M.fillMaxSize().padding(E), top(IW), Spacer(M.height(8)),
        Row(M.weight(1).fillMaxWidth(), { horizontalArrangement: gap(16) },
          Column(M.width(leftW).fillMaxHeight(), hero(h), Spacer(M.height(4)), change(leftW), Spacer(M.height(6)), stakeRow(M.fillMaxWidth().heightIn({ min: 36 }), leftW, 15),
            hasLine && body - leftH >= 36 ? curve(M.weight(1).fillMaxWidth().padding({ top: 8 })) : null),
          list(M.weight(1).fillMaxHeight(), body, rightW, [13], false))));
      const hs = fit(IW - chW - 12, 28, 40), head = 36 + 4 + heroH(hs) + 4;
      return root(Column(M.fillMaxSize().padding(E), top(IW), Spacer(M.height(4)), Row({ horizontalArrangement: gap(12), verticalAlignment: middle }, hero(hs, 1), change(IW, 15, false)), Spacer(M.height(4)),
        list(M.weight(1).fillMaxWidth(), IH - head, IW, [13], true)));
    }
    // Tall and large: the head, the line of closes, then the rows.
    const big = f === "large", sw = big ? Math.max(tw(stakeText, 15), tw("Your stake", 15)) + 36 : IW;
    const h = fit(big ? IW - sw - 12 : IW, big ? 34 : 28, 999), sH = big ? 0 : 8 + stakeH(IW, 15);
    const head = big ? Row(M.fillMaxWidth(), { horizontalArrangement: gap(12), verticalAlignment: Alignment.Bottom }, Column(M.weight(1), hero(h), Spacer(M.height(4)), change(IW - sw - 12)), stakeRow(M.width(sw).heightIn({ min: 44 }), sw, 15, true))
      : Column(M.fillMaxWidth(), hero(h), Spacer(M.height(4)), change(IW), Spacer(M.height(8)), stakeRow(M.fillMaxWidth().heightIn({ min: 36 }), IW, 15));
    const headH = 44 + Math.max(heroH(h) + 24, big ? 44 : 0) + sH, left = IH - headH - 12;
    const p = plan(IW, left, [15, 13]) || narrow, need = Math.max(1, marks.length) * p.pitch * fs, line = hasLine && left - need - (big ? 26 : 12) >= 48;
    return root(Column(M.fillMaxSize().padding(E), top(IW), Spacer(M.height(8)), head,
      line ? Column(M.weight(1).fillMaxWidth().padding({ top: 12, bottom: 8 }), { verticalArrangement: gap(4) }, big ? say("Last 30 days", 13, Normal, K.muted) : null, curve(M.weight(1).fillMaxWidth())) : Spacer(M.height(12)),
      list(line ? M.height(need).fillMaxWidth() : M.weight(1).fillMaxWidth(), line ? need : left, IW, [p.rs], false)));
  },
};
