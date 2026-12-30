/* ===== 화면부 ===== */
(() => {
  const { ROLE, EASY, JOB, ICON, WHY, TEACH } = Texts;
  const E = Engine,
    $ = (q) => document.querySelector(q),
    KEY = "infra-sim-v2",
    OLD = "infra-sim-v1"; // 예전 판에서 그리던 그림
  const esc = (t) =>
    String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const icon = (k, c = "currentColor") =>
    `<path d="${ICON[k]}" fill="none" stroke="${c}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  const KIND = (k) => E.KINDS[k] || E.GW[k];
  const NW = E.BOX.w,
    NH = E.BOX.h,
    GWW = 158,
    GH = 56;

  const saved = load(KEY);
  let S = saved || E.EX.shop(),
    sel = null,
    tab = "set",
    test = { a: "", b: "", p: 443, r: null },
    hack = { on: false, starts: [], first: null, worst: false },
    mission = null,
    step = 0,
    answer = null,
    sub = null, // 마지막 제출 결과
    ans = null, // 열어 본 정답
    wire = null,
    tie = null,
    tying = false,
    many = [], // 드래그로 한꺼번에 고른 것
    picking = false,
    box = null, // 끌고 있는 네모
    flows = true,
    easy = true,
    tour = null,
    V = { x: 0, y: 0, w: 1400 },
    undo = [],
    redo = [],
    drag = null;
  const tries = {}; // 문제마다 틀린 횟수
  let fresh = !saved; // 처음 온 사람에게는 1분 체험을 먼저 보여준다
  const done = new Set(readJson(KEY + "-done", readJson(OLD + "-done", [])));
  function readJson(k, d) {
    try {
      return JSON.parse(localStorage.getItem(k)) || d;
    } catch {
      return d;
    }
  }
  function load(key) {
    try {
      const t = localStorage.getItem(key);
      return t ? E.parse(t) : null;
    } catch {
      return null;
    }
  }
  function store() {
    if (tour !== null) return; // 체험 장면은 저장하지 않아 그리던 그림이 남는다
    try {
      localStorage.setItem(KEY, JSON.stringify(S));
      localStorage.setItem(KEY + "-done", JSON.stringify([...done]));
    } catch {
      toast("브라우저에 저장하지 못했어요. '파일로 저장'을 써 주세요.");
    }
  }
  let tt;
  function toast(m) {
    const t = $("#toast");
    t.textContent = m;
    t.classList.add("on");
    clearTimeout(tt);
    tt = setTimeout(() => t.classList.remove("on"), 2600);
  }

  const HS = () => (hack.worst ? E.worst(S) : S); // 해킹 계산에 쓰는 상태
  const name = (id) => (id === "any" ? "전체(any)" : (E.find(S, id) || { name: "?" }).name);
  function change(fn) {
    const before = JSON.stringify(S);
    tour = null;
    fn(S);
    E.tidy(S);
    if (JSON.stringify(S) !== before) {
      undo.push(before);
      if (undo.length > 100) undo.shift();
      redo = [];
    }
    after();
  }
  function after() {
    hack.starts = hack.starts.filter((i) => E.find(S, i));
    if (!hack.starts.length) hack.on = false;
    if (sel && !E.find(S, sel)) sel = null;
    if (wire && !wireOk(wire)) wire = null;
    many = sel || wire ? [] : many.filter((i) => E.find(S, i));
    if (test.r) test.r = E.find(S, test.a) && E.find(S, test.b) ? E.reach(S, test.a, test.b, test.p) : null;
    store();
    draw();
    panel();
  }
  function travel(from, to) {
    if (!from.length) return;
    tour = null;
    to.push(JSON.stringify(S));
    S = JSON.parse(from.pop());
    after();
  }
  function replace(s, m = null) {
    tour = null;
    undo.push(JSON.stringify(S));
    redo = [];
    S = s;
    sel = null;
    wire = null;
    many = [];
    mission = m;
    step = 0;
    answer = sub = ans = null;
    test = { a: "", b: "", p: 443, r: null };
    hack = { on: false, starts: [], first: null, worst: hack.worst };
    after();
    fit();
  }

  /* ----- 그림 ----- */
  const VC = { 10: "#1f5f8b", 20: "#a2470f", 30: "#1e6b4a", 40: "#7a3f98", 50: "#8a5a00", 60: "#a3264f" }; // VLAN 이름표 색
  const callOf = (w) => ((E.find(S, w.a) || {}).calls || []).find((c) => c.id === w.b);
  const wireOk = (w) => {
    const a = E.find(S, w.a),
      b = E.find(S, w.b);
    if (!a || !b) return false;
    return w.t === "g" ? a.links.includes(w.b) : w.t === "c" ? !!callOf(w) : !!a.up && a.up.id === w.b;
  };
  const wires = () => {
    // 화면에 그릴 연결선: 장비-구역, 장비-장비(한 번만)
    const out = [];
    S.gws.forEach((g, i) =>
      g.links.forEach((t) => {
        const j = S.gws.findIndex((x) => x.id === t);
        if (j < 0 || j > i) out.push({ a: g, b: E.find(S, t) });
      }),
    );
    return out.filter((w) => w.b);
  };
  const sameWire = (w, a, b) => !!w && ((w.a === a && w.b === b) || (w.a === b && w.b === a));
  const ratio = () => {
    const c = $("#cv");
    return c.clientWidth && c.clientHeight ? c.clientHeight / c.clientWidth : 820 / 1400;
  };
  function view() {
    $("#cv").setAttribute("viewBox", `${V.x} ${V.y} ${V.w} ${V.w * ratio()}`);
  }
  function fit() {
    // 그림 전체가 보이게
    const bs = [
      ...S.zones.map((z) => [z.x, z.y, z.x + z.w, z.y + z.h]),
      ...[...S.nodes, ...S.gws].map((n) => [n.x - 80, n.y - 30, n.x + 80, n.y + 30]),
    ];
    const m = (i, f, d) => (bs.length ? f(...bs.map((b) => b[i])) : d),
      x0 = m(0, Math.min, 0) - 24,
      y0 = m(1, Math.min, 0) - 24,
      x1 = m(2, Math.max, 900) + 24,
      y1 = m(3, Math.max, 600) + 24,
      r = ratio(),
      w = Math.max(700, x1 - x0, (y1 - y0) / r);
    V = { x: (x0 + x1 - w) / 2, y: (y0 + y1 - w * r) / 2, w };
    view();
  }
  function seen(o) {
    // 화면 밖으로 나가면 전체 맞춤
    const [l, t, r, b] = o.w ? [o.x, o.y, o.x + o.w, o.y + o.h] : [o.x - 80, o.y - 30, o.x + 80, o.y + 30];
    if (l < V.x || t < V.y || r > V.x + V.w || b > V.y + V.w * ratio()) fit();
  }
  function zoom(k, cx = V.x + V.w / 2, cy = V.y + (V.w * ratio()) / 2) {
    const w = Math.max(500, Math.min(3200, V.w * k)),
      f = w / V.w;
    V = { x: cx - (cx - V.x) * f, y: cy - (cy - V.y) * f, w };
    view();
  }
  const edge = (g, z) =>
    z.w === undefined ? [z.x, z.y] : [Math.max(z.x, Math.min(g.x, z.x + z.w)), Math.max(z.y, Math.min(g.y, z.y + z.h))];
  function route(aId, hops, bId) {
    // 그려진 선을 따라가는 경로
    const p = (o) => [o.x, o.y],
      a = E.find(S, aId),
      b = E.find(S, bId),
      out = a ? [p(a)] : [];
    (hops || []).forEach((h) => {
      const g = E.find(S, h.g),
        f = E.find(S, h.from),
        t = E.find(S, h.to);
      if (g && f && t) {
        out.push(edge(g, f), p(g));
        if (h.ok) out.push(edge(g, t));
      }
    });
    return b ? [...out, p(b)] : out;
  }
  const line = (pts, c, w, cls = "") =>
    `<polyline points="${pts.map((p) => p.join()).join(" ")}" fill="none" stroke="${c}" stroke-width="${w}" class="${cls}" stroke-linejoin="round" marker-end="url(#m${c === "#b3261e" ? "r" : "b"})" pointer-events="none"/>`;
  function cut(pts) {
    // 화살표가 상자에 가리지 않게 끝을 줄임
    const [a, b] = pts.slice(-2),
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      k = Math.min(Math.abs(dx) ? (NW / 2 + 5) / Math.abs(dx) : 9, Math.abs(dy) ? (NH / 2 + 5) / Math.abs(dy) : 9, 0.9);
    return [...pts.slice(0, -1), [b[0] - dx * k, b[1] - dy * k]];
  }
  const gwNote = (g) => {
    const m = E.GW[g.kind],
      p = m.prot;
    if (g.kind === "l4") return "나눠 보냄";
    if (m.mode === "rule") return `규칙 ${g.rules.length}개${m.vpn ? (g.mfa ? " · 다중인증" : " · 약함") : ""}`;
    if (m.mode === "acl" && g.rules.length) return `규칙 ${g.rules.length}개`;
    return p.includes("swg")
      ? "위험 사이트 차단"
      : p.includes("ndlp")
        ? "개인정보 검사"
        : p.includes("waf")
          ? "웹 공격 차단"
          : p.includes("ips")
            ? "443은 못 봄"
            : p.includes("tls")
              ? "암호 풀어 검사"
              : p.includes("ddos")
                ? "디도스 방어"
                : "막지 않음";
  };
  const isHost = (n) => n.kind !== "user" && n.kind !== "attacker" && !E.KINDS[n.kind].mg;
  // 서비스 요청이 지나는 순서 번호 (사용자 1, WEB 2, WAS 3 ...)
  function order() {
    const m = new Map(),
      u = S.nodes.find((n) => n.kind === "user");
    if (!u) return m;
    S.nodes
      .filter((n) => n.kind === "web" && n.up)
      .forEach((w) => {
        m.set(u.id, 1).set(w.id, 2);
        // 막혔는지는 따지지 않는다 (고장 찾기에서 정답이 보이지 않게)
        for (let c = w, i = 3; (c = c.up && E.find(S, c.up.id)) && !m.has(c.id); i++) m.set(c.id, i);
      });
    return m;
  }
  const spare = (o) =>
    o.ha
      ? `<rect x="${o.x - NW / 2 + 6}" y="${o.y - NH / 2 + 7}" width="${NW}" height="${NH}" rx="7" fill="#dfe5ea" stroke="#5b6675"><title>예비 장비 있음</title></rect>`
      : "";
  const tagV = (v, x, y) =>
    `<g transform="translate(${x} ${y})"><title>VLAN ${v}</title><rect width="62" height="19" rx="5" fill="${VC[v]}" stroke="#fff"/><text x="31" y="14" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">VLAN ${v}</text></g>`;
  function mapSvg() {
    const plain = easy && !E.LESSONS.some((x) => x.id === mission), // 기초 과정에서는 IP를 봐야 한다
      num = plain ? order() : new Map();
    // 지금 상태(S)를 그림으로. 비교 화면에서도 같이 쓴다
    const R = hack.on ? E.attack(HS(), hack.starts) : null,
      o = [];
    o.push(
      `<defs><marker id="mr" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 8 4 0 8Z" fill="#b3261e"/></marker><marker id="mb" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 8 4 0 8Z" fill="#1f5f8b"/></marker><marker id="mg" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 8 4 0 8Z" fill="#1e6b4a"/></marker><marker id="mf" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 8 4 0 8Z" fill="#6f9dbb"/></marker></defs>`,
    );
    const hitLine = (d, a, b) =>
      `<line data-w="${d}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="transparent" stroke-width="18" class="wire"><title>누르면 선을 끊거나 중간에 장비를 넣을 수 있어요</title></line>`;
    wires().forEach(({ a, b }) => {
      const gg = b.w === undefined,
        e = edge(a, b),
        v = E.GW[a.kind].vpn || (gg && E.GW[b.kind].vpn),
        on = wire && wire.t === "g" && sameWire(wire, a.id, b.id);
      o.push(
        `<line x1="${a.x}" y1="${a.y}" x2="${e[0]}" y2="${e[1]}" stroke="${on ? "#1f8bd0" : v ? "#1f5f8b" : "#5b6675"}" stroke-width="${on ? 6 : 3}" ${v ? 'stroke-dasharray="8 5"' : ""}/>${gg ? "" : `<circle cx="${e[0]}" cy="${e[1]}" r="5" fill="#5b6675"/>`}` +
          hitLine(`g|${a.id}|${b.id}`, [a.x, a.y], e),
      );
    });
    S.zones.forEach((z) => {
      const r = ROLE[z.role];
      o.push(
        `<g class="zone" data-id="${z.id}" tabindex="0" role="button" aria-label="${esc(z.name)} 구역"><rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="8" fill="${r[1]}" stroke="${r[2]}" stroke-width="${sel === z.id ? 4 : 2}"/><text x="${z.x + 12}" y="${z.y + 23}" font-size="18" font-weight="700" fill="${r[2]}">${esc(z.name)}</text><text x="${z.x + 12}" y="${z.y + 41}" font-size="13" fill="#5b6675">${plain ? EASY[z.role] : z.role === "internet" ? "공인 IP" : E.ip(S, z.id)}</text>${z.vlan ? tagV(z.vlan, z.x + z.w - 72, z.y + 9) : ""}<path data-size="${z.id}" d="M${z.x + z.w - 26} ${z.y + z.h - 4}h22v-22Z" fill="${r[2]}" style="cursor:nwse-resize"><title>끌어서 크기 바꾸기</title></path></g>`,
      );
    });
    const L = [],
      X = [];
    if (R && !(tab === "hack" && hack.show)) {
      R.owned.forEach((v, id) => v.from && L.push(line(cut(route(v.from, v.hops, id)), "#b3261e", 4, "flow")));
      R.leaks.forEach((v, id) => {
        if (v.from !== id && !R.owned.has(id)) {
          L.push(line(cut(route(v.from, v.hops, id)), "#b3261e", 4, "flow"));
        }
      });
    }
    const sb = R && tab === "hack" && hack.show ? E.explain(HS(), R).find((b) => b.id === hack.show) : null,
      T = sb ? { a: sb.a, b: sb.id, r: { ok: sb.ok, hops: sb.hops, gws: [] } } : tab === "test" && test.r ? test : null;
    if (T && !T.r.ok && !T.r.hops.length) {
      const b = E.find(S, T.b);
      if (b)
        X.push(
          `<g pointer-events="none"><circle cx="${b.x}" cy="${b.y - NH / 2 - 4}" r="13" fill="#b3261e"/><path d="M${b.x - 5} ${b.y - NH / 2 - 9}l10 10m0-10-10 10" stroke="#fff" stroke-width="3"/></g>`,
        );
    }
    if (T) {
      const pts = route(T.a, T.r.hops, T.r.ok ? T.b : "");
      if (pts.length > 1) L.push(line(T.r.ok ? cut(pts) : pts, T.r.ok ? "#1f5f8b" : "#b3261e", 4, "flow"));
      if (!T.r.ok && pts.length > 1) {
        const [x, y] = pts[pts.length - 1];
        X.push(
          `<g pointer-events="none"><circle cx="${x}" cy="${y - GH / 2 - 4}" r="13" fill="#b3261e"/><path d="M${x - 5} ${y - GH / 2 - 9}l10 10m0-10-10 10" stroke="#fff" stroke-width="3"/></g>`,
        );
      }
    }
    // 통신 선: 통하면 초록, 막히면 빨강. 문제를 푸는 중에는 정답이 보이지 않게 회색
    if (flows && !R && !(tab === "test" && test.r))
      S.nodes.forEach((n) =>
        (n.calls || []).forEach((c) => {
          const t = E.find(S, c.id);
          if (!t) return;
          const on = wire && wire.t === "c" && wire.a === n.id && wire.b === t.id,
            ok = quiet() || E.reach(S, n.id, t.id, c.port).ok,
            col = quiet() ? "#5b6675" : ok ? "#1e6b4a" : "#b3261e",
            d = Math.hypot(t.x - n.x, t.y - n.y) || 1,
            ox = (-(t.y - n.y) / d) * 9, // 요청 흐름 선과 겹치지 않게 살짝 옆으로
            oy = ((t.x - n.x) / d) * 9,
            p = cut([
              [n.x + ox, n.y + oy],
              [t.x + ox, t.y + oy],
            ]),
            from = cut([p[1], p[0]].map((q, i) => (i ? q : [t.x + ox, t.y + oy])))[1], // 출발 상자의 가장자리
            gap = Math.hypot(p[1][0] - from[0], p[1][1] - from[1]),
            mx = (from[0] + p[1][0]) / 2,
            my = (from[1] + p[1][1]) / 2;
          o.push(
            `<line class="call" x1="${p[0][0]}" y1="${p[0][1]}" x2="${p[1][0]}" y2="${p[1][1]}" stroke="${on ? "#1f8bd0" : col}" stroke-width="${on ? 5 : 2.5}" stroke-dasharray="9 4" marker-end="url(#m${quiet() ? "f" : ok ? "g" : "r"})"/>`,
          );
          // 가까운 장비끼리는 글자를 가리지 않게 포트를 뺀다. 누르면 오른쪽에 나온다
          if (gap > 90)
            X.push(
              `<g pointer-events="none"><rect x="${mx - 27}" y="${my - 10}" width="54" height="20" rx="5" fill="#fff" stroke="${col}"/><text x="${mx}" y="${my + 4.5}" text-anchor="middle" font-size="12" font-weight="700" fill="${col}">${ok ? "" : "× "}${c.port}</text></g>`,
            );
          o.push(hitLine(`c|${n.id}|${t.id}`, ...p));
        }),
      );
    if (flows && !R && !(tab === "test" && test.r))
      S.nodes.forEach((n) => {
        const t = n.up && E.find(S, n.up.id);
        if (!t) return;
        const on = wire && wire.t === "u" && wire.a === n.id,
          p = cut([
            [n.x, n.y],
            [t.x, t.y],
          ]);
        o.push(
          `<line x1="${n.x}" y1="${n.y}" x2="${p[1][0]}" y2="${p[1][1]}" stroke="${on ? "#1f8bd0" : "#8fb3cc"}" stroke-width="${on ? 5 : 2}" stroke-dasharray="3 4" marker-end="url(#mf)"/>` +
            hitLine(`u|${n.id}|${t.id}`, [n.x, n.y], p[1]),
        );
      });
    o.push(...L);
    S.gws.forEach((g) => {
      const hot = R && R.steps.some((t) => ((R.owned.get(t.to) || {}).gws || []).includes(g.id));
      o.push(
        `<g class="gw" data-id="${g.id}" tabindex="0" role="button" aria-label="${esc(g.name)}${g.off ? " 꺼짐" : ""}">${spare(g)}<rect class="b" x="${g.x - GWW / 2}" y="${g.y - GH / 2}" width="${GWW}" height="${GH}" rx="7" fill="${g.off ? "#87909b" : "#1f2933"}" stroke="${sel === g.id ? "#1f8bd0" : hot ? "#b3261e" : "#1f2933"}" stroke-width="${sel === g.id || hot ? 4 : 1}"/><g transform="translate(${g.x - GWW / 2 + 9} ${g.y - 9}) scale(1.15)">${icon(KIND(g.kind).ic, "#fff")}</g><text x="${g.x - GWW / 2 + 34}" y="${g.y - 3}" font-size="15" font-weight="700" fill="#fff">${esc(g.name.length > 9 ? g.name.slice(0, 8) + "…" : g.name)}</text><text x="${g.x - GWW / 2 + 34}" y="${g.y + 16}" font-size="13" fill="${g.off ? "#fff" : "#c9d2dc"}">${g.off ? "꺼짐" : gwNote(g)}</text>${g.waf ? `<g transform="translate(${g.x - 45} ${g.y + GH / 2 - 2})"><rect width="90" height="21" rx="5" fill="#1e6b4a"/><text x="45" y="15" text-anchor="middle" font-size="11.500" font-weight="700" fill="#fff">+ 웹방화벽</text></g>` : ""}</g>`,
      );
    });
    S.nodes.forEach((n) => {
      const own = R && R.owned.has(n.id),
        lk = R && R.leaks.has(n.id),
        th = R && R.touch.has(n.id);
      const [bg, st, tx, tag] = own
        ? ["#b3261e", "#7d1a14", "#fff", n.kind === "attacker" ? "공격 시작점" : lk ? "장악 · 유출" : "장악됨"]
        : lk
          ? ["#fdecea", "#b3261e", "#1f2933", "정보 유출"]
          : th
            ? ["#fff4d6", "#b98a1b", "#1f2933", "접근 가능"]
            : n.off
              ? ["#dde1e6", "#87909b", "#4a5563", "꺼짐"]
              : ["#fff", "#5b6675", "#1f2933", ""];
      const weak = Object.values(n.weak).some(Boolean);
      o.push(
        `<g class="node" data-id="${n.id}" tabindex="0" role="button" aria-label="${esc(n.name)} ${tag}">${spare(n)}<rect class="b" x="${n.x - NW / 2}" y="${n.y - NH / 2}" width="${NW}" height="${NH}" rx="7" fill="${bg}" stroke="${sel === n.id ? "#1f8bd0" : st}" stroke-width="${sel === n.id ? 4 : lk && !own ? 3 : 1.5}" ${n.zone ? "" : 'stroke-dasharray="5 4"'}/><g transform="translate(${n.x - NW / 2 + 9} ${n.y - 9}) scale(1.15)">${icon(KIND(n.kind).ic, tx)}</g><text x="${n.x - NW / 2 + 36}" y="${n.y - 3}" font-size="15" font-weight="700" fill="${tx}">${esc(n.name.length > 9 ? n.name.slice(0, 8) + "…" : n.name)}</text><text x="${n.x - NW / 2 + 36}" y="${n.y + 16}" font-size="13" fill="${own ? "#fff" : lk ? "#b3261e" : th ? "#8a5a00" : "#5b6675"}" font-weight="${tag ? 700 : 400}">${tag || (!n.zone ? "구역 밖" : (plain && JOB[n.kind]) || E.ip(S, n.id))}</text>${weak && !own ? `<circle cx="${n.x + NW / 2 - 9}" cy="${n.y - NH / 2 + 9}" r="4.500" fill="#d9822b"><title>약점 있음</title></circle>` : ""}${num.has(n.id) ? `<circle cx="${n.x - NW / 2 + 2}" cy="${n.y - NH / 2 + 2}" r="12" fill="#1f5f8b" stroke="#fff" stroke-width="2"/><text x="${n.x - NW / 2 + 2}" y="${n.y - NH / 2 + 7}" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">${num.get(n.id)}</text>` : ""}${n.vlan ? tagV(n.vlan, n.x + NW / 2 - 60, n.y + NH / 2 - 8) : ""}</g>`,
      );
    });
    // 고른 장비가 좋은 자리에 있지 않으면 추천 구역을 표시
    const lost = !tying && !quiet() && S.nodes.find((n) => n.id === sel);
    if (lost && Guide.place(S, lost).level !== "good")
      Guide.zonesFor(S, lost).forEach((z) =>
        X.push(
          `<g pointer-events="none"><rect x="${z.x - 5}" y="${z.y - 5}" width="${z.w + 10}" height="${z.h + 10}" rx="11" fill="none" stroke="#1e6b4a" stroke-width="4" stroke-dasharray="10 6"/><rect x="${z.x + z.w - 86}" y="${z.y - 16}" width="82" height="24" rx="5" fill="#1e6b4a"/><text x="${z.x + z.w - 45}" y="${z.y + 1}" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">추천 자리</text></g>`,
        ),
      );
    const so = !tying && sel && E.find(S, sel); // 고른 장비 오른쪽의 선 잇기 손잡이
    if (so) {
      const [hx, hy] = so.w === undefined ? [so.x + NW / 2 + 1, so.y] : [so.x + so.w, so.y + so.h / 2];
      X.push(
        `<g data-tie="${so.id}" class="tie"><circle data-tie="${so.id}" cx="${hx}" cy="${hy}" r="12" fill="#1f8bd0" stroke="#fff" stroke-width="2"/><path d="M${hx - 5} ${hy}h10M${hx} ${hy - 5}v10" stroke="#fff" stroke-width="2.500" pointer-events="none"/><title>여기를 잡고 다른 장비나 구역으로 끌면 선이 이어져요</title></g>`,
      );
    }
    if (tie) {
      const a = E.find(S, tie.id),
        c = a && (a.w === undefined ? [a.x, a.y] : [a.x + a.w / 2, a.y + a.h / 2]);
      if (a)
        X.push(
          (a.w === undefined
            ? `<rect x="${a.x - NW / 2 - 4}" y="${a.y - NH / 2 - 5}" width="${NW + 8}" height="${NH + 10}" rx="10"`
            : `<rect x="${a.x - 3}" y="${a.y - 3}" width="${a.w + 6}" height="${a.h + 6}" rx="10"`) +
            ` fill="none" stroke="#1f8bd0" stroke-width="4" pointer-events="none"/>` +
            (tie.to
              ? `<line x1="${c[0]}" y1="${c[1]}" x2="${tie.to[0]}" y2="${tie.to[1]}" stroke="#1f8bd0" stroke-width="4" stroke-dasharray="8 5" pointer-events="none"/>`
              : ""),
        );
    }
    return o.join("") + X.join("");
  }
  // 제출해서 틀린 곳은 빨강, 정답 그림에서 바뀐 곳은 초록으로 두른다
  function rings() {
    const [ids, c, t] = showing()
      ? [ans.diff, "#1e6b4a", "바뀐 곳"]
      : sub && !sub.all && sub.shape === shape()
        ? [[...new Set(sub.v.flatMap((x) => x.at))], "#b3261e", "틀린 곳"]
        : [[]];
    return ids
      .map((id) => E.find(S, id))
      .filter(Boolean)
      .map(
        (o) =>
          `<g class="ring" pointer-events="none"><rect x="${o.x - NW / 2 - 7}" y="${o.y - NH / 2 - 7}" width="${NW + 14}" height="${NH + 14}" rx="12" fill="none" stroke="${c}" stroke-width="4"/><rect x="${o.x + NW / 2 - 62}" y="${o.y - NH / 2 - 20}" width="66" height="23" rx="5" fill="${c}"/><text x="${o.x + NW / 2 - 29}" y="${o.y - NH / 2 - 4}" text-anchor="middle" font-size="13.500" font-weight="700" fill="#fff">${t}</text></g>`,
      )
      .join("");
  }
  // 한꺼번에 고른 것과, 끌고 있는 네모
  function picks() {
    const f = `fill="#1f8bd0" fill-opacity=".14" stroke="#1f8bd0"`,
      b = box && box.to && span(box);
    return (
      `<g pointer-events="none">` +
      many
        .map((id) => around(E.find(S, id), 5))
        .map(
          ([x, y, X, Y]) =>
            `<rect class="pick" x="${x}" y="${y}" width="${X - x}" height="${Y - y}" rx="10" ${f} stroke-width="4"/>`,
        )
        .join("") +
      (b
        ? `<rect class="lasso" x="${b[0]}" y="${b[1]}" width="${b[2] - b[0]}" height="${b[3] - b[1]}" ${f} stroke-width="2.500" stroke-dasharray="8 5"/>`
        : "") +
      `</g>`
    );
  }
  const around = (o, m = 0) =>
    o.w === undefined
      ? [o.x - NW / 2 - m, o.y - NH / 2 - m, o.x + NW / 2 + m, o.y + NH / 2 + m]
      : [o.x - m, o.y - m, o.x + o.w + m, o.y + o.h + m];
  const span = (b) => [Math.min(b.x, b.to[0]), Math.min(b.y, b.to[1]), Math.max(b.x, b.to[0]), Math.max(b.y, b.to[1])];
  // 장비는 네모에 닿기만 해도, 구역은 통째로 들어와야 고른다
  function inside(b) {
    const [x, y, X, Y] = span(b);
    return [
      ...S.zones.filter((z) => z.x >= x && z.y >= y && z.x + z.w <= X && z.y + z.h <= Y),
      ...[...S.nodes, ...S.gws].filter((o) => {
        const a = around(o);
        return a[0] <= X && a[2] >= x && a[1] <= Y && a[3] >= y;
      }),
    ].map((o) => o.id);
  }
  const flip = (id) => (many.includes(id) ? many.filter((i) => i !== id) : [...many, id]);
  function draw() {
    $("#cv").innerHTML = mapSvg() + rings() + picks();
    $("#cap").textContent = S.title ? `예제: ${S.title}` : "";
    $("#cv").classList.toggle("tying", tying || picking);
    const v = E.service(S),
      bad = v.filter((x) => !x.ok),
      b = $("#svc");
    b.className = v.length && !bad.length ? "ok" : "no";
    b.textContent = !v.length ? "WEB 없음" : bad.length ? `서비스 끊김 ${bad.length}곳` : "서비스 정상";
    b.title = v.map((x) => `${x.name}: ${x.ok ? "정상" : "끊김"} (${x.why})`).join("\n");
    $("#undo").disabled = !undo.length;
    $("#redo").disabled = !redo.length;
  }

  /* ----- 오른쪽 패널 ----- */
  const opt = (v, t, cur) =>
    `<option value="${esc(v)}" ${String(v) === String(cur) ? "selected" : ""}>${esc(t)}</option>`;
  const nodesOpt = (cur) =>
    S.nodes
      .filter((n) => !E.KINDS[n.kind].mg)
      .map((n) => opt(n.id, n.name, cur))
      .join("");
  // 구역 안에서 따로 쓰는 VLAN 번호들
  const lans = (zid, cur = "") =>
    E.VLANS.filter((v) => cur === `${zid}@${v}` || S.nodes.some((n) => n.zone === zid && n.vlan === v));
  const vlanOpt = (cur, none) => opt("", none, cur || "") + E.VLANS.map((v) => opt(v, `VLAN ${v}`, cur)).join("");
  const refOpt = (cur) =>
    opt("any", "전체(any)", cur) +
    `<optgroup label="구역">${S.zones
      .map(
        (z) =>
          opt(z.id, z.name, cur) +
          lans(z.id, cur)
            .map((v) => opt(`${z.id}@${v}`, `${z.name} VLAN ${v}`, cur))
            .join(""),
      )
      .join("")}</optgroup><optgroup label="서버·사람">${nodesOpt(cur)}</optgroup>`;
  const portOpt = (cur, any) =>
    (any ? opt("any", "전체", cur) : "") +
    Object.keys(E.PORTS)
      .map((p) => opt(p, p, cur))
      .join("");
  const chk = (act, on, t, d = "") =>
    `<label class="r"><input type="checkbox" data-act="${act}" ${on ? "checked" : ""}><span>${t}${d ? `<br><span class="sub">${d}</span>` : ""}</span></label>`;
  const about = (k) => {
    const m = KIND(k);
    return `<p>${m.desc}</p>${m.fx ? `<p class="sub"><b>이 연습기에서:</b> ${m.fx}</p>` : `<p class="sub"><b>설명용</b> 장비입니다. 넣어도 계산 결과는 바뀌지 않습니다.</p>`}${m.ex ? `<p class="sub"><b>제품 예:</b> ${m.ex}</p>` : ""}`;
  };
  /* ----- 놓을 자리와 연결 가이드 ----- */
  const GL = {
    good: ["좋은 자리예요", "ok"],
    ok: ["상황에 따라 달라요", "wait"],
    bad: ["옮기는 게 좋아요", "no"],
    none: ["아직 덜 됐어요", "wait"],
  };
  // 문제를 푸는 중에는 정답이 보이지 않게 점검을 숨긴다
  const quiet = () => [...E.MISSIONS, ...E.FAULTS].some((x) => x.id === mission);
  const todoList = (l) =>
    l.length
      ? `<ul class="pl">${l.map(([t, ok, how]) => `<li><span class="${ok ? "ok" : "wait"}">${ok ? "됨" : "할 일"}</span> ${esc(t)}${ok || !how ? "" : `<br><span class="sub">${esc(how)}</span>`}</li>`).join("")}</ul>`
      : "";
  function where(o) {
    if (S.zones.includes(o)) {
      const [what, how] = Guide.ZONE[o.role];
      return `<section class="gd"><h3>무엇을 두면 좋을까요?</h3><p><b>${what}</b></p><p>${how}</p>${quiet() ? "" : todoList(Guide.todo(S, o))}</section>`;
    }
    const g = Guide.of(o.kind),
      p = Guide.place(S, o),
      better = S.nodes.includes(o) && p.level !== "good" ? Guide.zonesFor(S, o) : [];
    return `<section class="gd"><h3>어디에 놓을까요?</h3><p><b>${g.at}</b></p>${g.way ? `<p class="way">${g.way.map((x) => (x === "*" ? `<b>${E.KINDS[o.kind] ? E.KINDS[o.kind].name : E.GW[o.kind].name}</b>` : `<span>${x}</span>`)).join("<i>→</i>")}</p>` : ""}${
      quiet()
        ? `<p class="sub">문제를 푸는 중이라 지금 자리 점검은 숨겼어요.</p>`
        : `<p><span class="tag ${GL[p.level][1]}">${GL[p.level][0]}</span> ${esc(p.why)}</p>${better.length ? `<div class="bar">${better.map((z) => `<button data-act="move:${z.id}">${esc(E.josa(z.name, "으로", "로"))} 옮기기</button>`).join("")}</div>` : p.level !== "good" && p.level !== "ok" && S.nodes.includes(o) ? `<p class="sub">추천 구역이 그림에 없어요. 왼쪽 '구역'에서 먼저 추가하세요.</p>` : ""}`
    }<h3>어떻게 연결할까요?</h3><p>${g.link}</p>${quiet() ? "" : todoList(Guide.todo(S, o))}${g.tip ? `<p class="sub"><b>주의:</b> ${g.tip}</p>` : ""}</section>`;
  }
  function checkup() {
    // 아무것도 안 골랐을 때: 그림 전체에서 자리를 다시 볼 장비
    if (quiet()) return "";
    const l = Guide.review(S);
    return `<h3>지금 그림 점검</h3>${l.length ? `<p class="sub">자리나 연결을 다시 볼 장비입니다. 누르면 이유와 추천 자리가 나와요.</p>${l.map((x) => `<button class="rv" data-act="see:${x.id}"><span class="tag ${GL[x.level][1]}">${GL[x.level][0]}</span> <b>${esc(x.name)}</b><br><span class="sub">${esc(x.why)}</span></button>`).join("")}` : `<p>모든 장비가 좋은 자리에 있어요.</p>`}`;
  }
  const need = (k, t) =>
    `${t}${E.has(S, k) ? "" : ` <b class="warn">${E.josa(E.KINDS[k].name, "이", "가")} 없어 지금은 효과 없음</b>`}`;
  function defs(n) {
    const d = n.def,
      pc = E.is(n, "pc"),
      db = n.kind === "db";
    if (n.kind === "pam" || n.kind === "dbac") return "";
    return `<h3>보호 설정</h3>${db ? chk("def:gate", d.gate, "DB 접근제어로만 접속", need("dbac", "업무 서버와 접근제어 장비만 DB에 붙습니다.")) + chk("def:enc", d.enc, "DB 암호화", need("kms", "DB를 직접 훔쳐도 내용을 못 봅니다. 업무 서버를 통한 조회는 못 막습니다.")) : ""}${!db && !pc ? chk("def:gate", d.gate, "서버 접근제어로만 관리 접속", need("pam", "22, 3389, 445 접속을 접근제어 장비에서만 받습니다.")) : ""}${!db ? chk("def:otp", d.otp, "관리 접속에 2차 인증", need("otp", "비밀번호를 알아도 바로 못 들어옵니다.")) : ""}${chk("def:hfw", d.hfw, "서버 자체 방화벽", "같은 구역에서 오는 접속은, 이 서버에 요청을 넘기거나 통신 선을 이은 장비와 접근제어 장비만 받습니다.")}${chk("def:edr", d.edr, "EDR 설치", need("edr", "메일 악성코드를 막고, 다른 침입은 탐지합니다."))}${n.kind !== "backup" ? chk("def:bak", d.bak, "백업 받기", need("backup", "랜섬웨어에 걸려도 되살릴 수 있습니다.")) : ""}`;
  }
  const power = (o) =>
    `<h3>고장</h3>${chk("off:" + o.id, o.off, "이 장비 꺼 보기", "고장이나 정전으로 멈춘 상황입니다.")}${chk("ha:" + o.id, o.ha, "예비 장비 두기 (이중화)", "똑같은 장비를 하나 더 두어, 꺼지면 바로 이어받습니다.")}`;
  function vlanBox(n) {
    const z = E.find(S, n.zone);
    if (!z || z.role === "internet") return "";
    return `<h3>VLAN</h3><div class="f"><span>번호</span><select data-act="vlan">${vlanOpt(n.vlan, z.vlan ? `구역과 같음 (VLAN ${z.vlan})` : "나누지 않음")}</select></div><p class="sub">같은 구역이어도 번호가 다르면 바로 통신하지 못합니다. 구역에 이어진 L3 스위치나 방화벽의 규칙을 거쳐야 합니다.</p>`;
  }
  function callBox(n) {
    if (n.kind === "attacker") return "";
    const l = (n.calls || []).map((c) => [c, E.find(S, c.id)]).filter((x) => x[1]);
    return `<h3>통신 선</h3>${l.length ? l.map(([c, t]) => `<div class="box row"><div>${quiet() ? "" : E.reach(S, n.id, t.id, c.port).ok ? `<span class="ok">통함</span> ` : `<span class="no">막힘</span> `}<b>${esc(t.name)}</b> ${c.port}번</div><button data-act="callsee:${t.id}">보기</button></div>`).join("") : `<p class="sub">이 장비가 통신해야 하는 다른 장비로 파란 ＋를 끌면 선이 생겨요. 여러 개 그을 수 있습니다.</p>`}`;
  }
  function pNode(n) {
    const web = isHost(n),
      w = E.is(n, "pc")
        ? ["mail", "pw"]
        : n.kind === "db" || E.is(n, "file")
          ? ["pw"]
          : E.KINDS[n.kind].fwd
            ? ["app", "admin", "authz", "pw"]
            : ["app", "admin", "pw"];
    return `<h2>${esc(n.name)}</h2><div class="f"><span>이름</span><input type="text" data-act="name" maxlength="20" value="${esc(n.name)}"></div>
    <p class="sub">구역: ${n.zone ? esc(name(n.zone)) : "없음 (구역 안으로 끌어다 놓으세요)"} · 연습용 IP: ${E.ip(S, n.id)}</p>${about(n.kind)}${where(n)}${vlanBox(n)}
    ${
      web
        ? `<h3>열어둘 포트</h3>${Object.entries(E.PORTS)
            .map(([p, t]) => chk("port:" + p, n.ports.includes(Number(p)), `<b>${p}</b> ${t}`))
            .join("")}`
        : ""
    }
    ${
      E.KINDS[n.kind].fwd
        ? `<h3>요청을 넘길 다음 서버</h3><div class="f"><span>서버</span><select data-act="up">${opt("", "없음", n.up ? n.up.id : "")}${S.nodes
            .filter((m) => m.id !== n.id && ["proxy", "apigw", "was", "db", "web"].includes(m.kind))
            .map((m) => opt(m.id, m.name, n.up && n.up.id))
            .join(
              "",
            )}</select></div>${n.up ? `<div class="f"><span>포트</span><select data-act="upport">${portOpt(n.up.port)}</select></div>` : ""}`
        : ""
    }${callBox(n)}
    ${web ? `<h3>약점 (체크하면 공격에 이용됨)</h3>${w.map((k) => chk("weak:" + k, n.weak[k], WHY[k][0], WHY[k][1])).join("")}${defs(n)}<h3>기록</h3>${chk("log", n.log, "로그를 관제로 보내기", "관제(SIEM) 장비가 있어야 탐지됩니다.")}${power(n)}` : ""}
    <div class="bar">${isHost(n) || n.kind === "attacker" ? `<button data-act="hackme" class="bad">이 장비가 해킹됐다면?</button>` : ""}<button data-act="del">삭제</button></div>`;
  }
  function pGw(g) {
    const net = E.facesNet(S, g),
      m = E.GW[g.kind],
      ro = g.links.map((i) => S.gws.find((x) => x.id === i)).filter(Boolean);
    return `<h2>${esc(g.name)}</h2><div class="f"><span>이름</span><input type="text" data-act="name" maxlength="14" value="${esc(g.name)}"></div>${about(g.kind)}${where(g)}
    <h3>연결된 곳</h3><p class="sub">체크하거나, 그림에서 파란 ＋를 끌어 선을 이으세요.</p>${S.zones.map((z) => chk("link:" + z.id, g.links.includes(z.id), esc(z.name))).join("")}${ro.map((x) => chk("link:" + x.id, true, `${esc(x.name)} <span class="sub">(장비)</span>`)).join("")}
    ${
      m.mode !== "pass"
        ? `<h3>통과 규칙</h3>${g.rules.length ? `<div class="rule sub"><span></span><span>동작</span><span>출발</span><span>도착</span><span>포트</span></div>` : `<p class="sub">${m.mode === "acl" ? "규칙이 없어 모두 통과 중입니다. 하나라도 넣으면 나머지는 차단됩니다." : "규칙이 없어 모두 차단 중입니다."}</p>`}
    ${g.rules.map((r, i) => `<div class="rule"><span>${i + 1}</span><select data-act="r:${i}:act" aria-label="동작">${opt("allow", "허용", r.act)}${opt("deny", "차단", r.act)}</select><select data-act="r:${i}:src" aria-label="출발">${refOpt(r.src)}</select><select data-act="r:${i}:dst" aria-label="도착">${refOpt(r.dst)}</select><select data-act="r:${i}:port" aria-label="포트">${portOpt(r.port, 1)}</select><button data-act="rup:${i}" ${i ? "" : "disabled"} aria-label="위로">↑</button><button data-act="rdel:${i}" aria-label="규칙 삭제">×</button></div>`).join("")}<button data-act="radd">+ 규칙 추가</button>`
        : ""
    }
    ${net && m.nat ? `<h3>NAT (공인 IP → 사설 IP)</h3><p class="sub">인터넷에서 들어오려면 허용 규칙과 NAT가 둘 다 있어야 합니다. 같은 길에 있는 장비 중 한 대에만 넣으면 됩니다.</p>${g.nat.map((n, i) => `<div class="rule nat"><select data-act="n:${i}:node" aria-label="서버">${nodesOpt(n.node)}</select><select data-act="n:${i}:port" aria-label="포트">${portOpt(n.port)}</select><button data-act="ndel:${i}" aria-label="NAT 삭제">×</button></div><p class="sub">${E.natIp(S, g, i)}:${n.port} → ${E.ip(S, n.node)}:${n.port}</p>`).join("")}<button data-act="nadd">+ NAT 추가</button>` : ""}
    <h3>추가 기능</h3>${m.vpn ? chk("mfa", g.mfa, "다중인증 사용", "꺼져 있으면 훔친 계정으로 들어올 수 있습니다.") : m.nat && m.mode === "rule" ? chk("waf", g.waf, "웹방화벽(WAF) 붙이기", "알려진 웹 취약점 공격을 막습니다. 권한 미확인은 못 막습니다.") : ""}${m.prot.includes("ips") ? chk("tls", g.tls, "암호화 풀어서 검사", "켜야 443 안에 숨은 공격을 볼 수 있습니다.") : ""}${chk("log", g.log, "로그를 관제로 보내기")}${power(g)}
    ${["fw", "ngfw", "utm"].includes(g.kind) ? `<h3>명령어로 보면</h3><p class="sub">같은 설정을 리눅스 방화벽(iptables)으로 쓴 예입니다. 화면에서 바꾸면 같이 바뀝니다.</p><pre tabindex="0">${esc(E.iptables(S, g))}</pre>` : ""}
    <div class="bar"><button data-act="del">삭제</button></div>`;
  }
  function pWire(w) {
    const a = E.find(S, w.a),
      b = E.find(S, w.b);
    if (w.t === "u")
      return `<h2>요청 흐름</h2><p><b>${esc(a.name)}</b> → <b>${esc(b.name)}</b> (${a.up.port}번)</p><p class="sub">${esc(E.josa(a.name, "이", "가"))} 받은 요청을 ${esc(b.name)}에 넘긴다는 뜻입니다. 실제로 통하려면 중간 방화벽에도 규칙이 있어야 합니다.</p><div class="bar"><button data-act="wcheck">통신되는지 확인</button><button data-act="wdel" class="bad">끊기</button></div>`;
    if (w.t === "c") {
      const c = callOf(w),
        r = E.reach(S, a.id, b.id, c.port),
        fwd = E.KINDS[a.kind].fwd && ["web", "proxy", "apigw", "was", "db"].includes(b.kind);
      return `<h2>통신 선</h2><p><b>${esc(a.name)}</b> → <b>${esc(b.name)}</b></p><div class="f"><span>포트</span><select data-act="callport">${portOpt(c.port)}</select></div>${quiet() ? "" : `<div class="box ${r.ok ? "grn" : "red"}"><b>${r.ok ? "지금 통해요" : "지금 막혀 있어요"}</b><br><span class="sub">${esc(r.why)}</span></div>`}<p class="sub">두 장비가 통신해야 한다는 표시입니다. 선을 그어도 길이 저절로 열리지는 않아요. 다른 구역이나 VLAN이면 중간 방화벽에 규칙을 넣어야 초록색이 됩니다.</p><div class="bar"><button data-act="wcheck">어디서 막히는지 보기</button>${fwd ? `<button data-act="callup">서비스 요청을 이쪽으로 넘기기</button>` : ""}<button data-act="wdel" class="bad">선 지우기</button></div>`;
    }
    return `<h2>연결선</h2><p><b>${esc(a.name)}</b> ─ <b>${esc(b.name)}</b></p><h3>중간에 장비 넣기</h3><p class="sub">여기서 고르거나, 이 선을 고른 채 왼쪽 장비를 누르거나, 장비를 선 위로 끌어다 놓으세요.</p><select data-act="wins" aria-label="중간에 넣을 장비"><option value="">장비 고르기</option>${[
      ...new Set(Object.values(E.GW).map((x) => x.group)),
    ]
      .map(
        (t) =>
          `<optgroup label="${t}">${Object.entries(E.GW)
            .filter((x) => x[1].group === t)
            .map(([k, x]) => opt(k, x.name, ""))
            .join("")}</optgroup>`,
      )
      .join("")}</select><div class="bar"><button data-act="wdel" class="bad">선 끊기</button></div>`;
  }
  function lanNote(z) {
    const l = [...new Set(S.nodes.filter((n) => n.zone === z.id).map((n) => E.vlanOf(S, n)))].sort((a, b) => a - b);
    if (l.length < 2) return "";
    const g = S.gws.filter(
      (x) => x.links.includes(z.id) && E.GW[x.kind].mode !== "pass" && !E.GW[x.kind].vpn && x.kind !== "bridge",
    );
    return `<div class="box amb"><b>이 구역은 VLAN ${l.length}개로 나뉘어 있어요</b><br>${l
      .map(
        (v) =>
          `${v ? "VLAN " + v : "번호 없음"}: ${S.nodes
            .filter((n) => n.zone === z.id && E.vlanOf(S, n) === v)
            .map((n) => esc(n.name))
            .join(", ")}`,
      )
      .join(
        "<br>",
      )}<br><span class="sub">${g.length ? g.map((x) => `${esc(x.name)}: ${x.rules.length ? "규칙에 맞는 통신만 건너갑니다." : E.GW[x.kind].mode === "acl" ? "규칙이 없어 VLAN끼리 모두 통합니다. 규칙을 넣어야 나눈 효과가 있어요." : "규칙이 없어 VLAN끼리 모두 막힙니다."}`).join("<br>") : "바로 이어진 L3 스위치나 방화벽이 없어요."}</span></div>`;
  }
  const pZone = (z) =>
    `<h2>${esc(z.name)}</h2><div class="f"><span>이름</span><input type="text" data-act="name" maxlength="14" value="${esc(z.name)}"></div><div class="f"><span>용도</span><select data-act="role">${Object.entries(
      ROLE,
    )
      .map(([k, r]) => opt(k, r[0], z.role))
      .join("")}</select></div>${
      z.role === "internet"
        ? ""
        : `<div class="f"><span>VLAN</span><select data-act="vlan">${vlanOpt(z.vlan, "정하지 않음")}</select></div>${lanNote(z)}`
    }${where(z)}<p class="sub">같은 구역 안의 서버끼리는 방화벽을 거치지 않고 바로 통신합니다. VLAN 번호가 다르면 예외예요. 장비를 넣다가 자리가 모자라면 구역이 저절로 넓어집니다. 오른쪽 아래 세모를 끌어도 크기가 바뀝니다.</p><div class="bar"><button data-act="size:w">가로로 넓히기</button><button data-act="size:h">세로로 넓히기</button><button data-act="del">구역 삭제</button></div>`;
  const guide = () =>
    `<h2>이렇게 써 보세요</h2><button class="key" data-act="tour">1분 체험 보기</button>${checkup()}<h3>사용법</h3><ol><li>왼쪽에서 장비를 눌러 추가합니다. 서버는 구역 안에 놓습니다.</li><li>위쪽 <b>선 잇기</b>를 누르고 장비에서 장비로 끌면 이어집니다. 장비를 고르면 나오는 <b>파란 ＋</b>를 끌어도 됩니다. 서버에서 서버로 이으면 통하는지 색으로 보여줍니다.</li><li>선을 누르면 <b>끊거나 중간에 장비를 넣을</b> 수 있습니다.</li><li>한꺼번에 지우려면 위쪽 <b>여러 개 고르기</b>를 누르고 드래그로 감싼 뒤 Delete 키를 누릅니다. Shift를 누른 채 드래그해도 됩니다.</li><li>방화벽을 눌러 <b>규칙</b>과 <b>NAT</b>를 정합니다.</li><li><b>통신 확인</b>에서 어디서 막히는지 봅니다.</li><li><b>해킹</b>에서 시작점을 고르고, 장비를 바꿔 가며 결과를 비교합니다.</li><li><b>고장</b>에서 장비가 꺼져도 버티는지 봅니다.</li></ol><p>처음이면 <b>배우기</b> 탭의 기초 따라하기부터 해 보세요.</p><button class="key" data-act="m:b1">기초 따라하기 시작</button><div class="box amb">연습용으로 단순하게 만든 모델입니다. 여기서 안전하다고 실제 시스템이 안전한 것은 아닙니다. <b>회사의 실제 IP나 정책은 넣지 마세요.</b></div>`;

  function pTest() {
    const r = test.r;
    return `<h2>통신 확인</h2><p class="sub">출발지에서 도착지까지 어느 장비를 지나고 어디서 막히는지 보여줍니다.</p>
    <div class="f"><span>출발</span><select data-act="t:a">${opt("", "선택", test.a)}${nodesOpt(test.a)}</select></div><div class="f"><span>도착</span><select data-act="t:b">${opt("", "선택", test.b)}${nodesOpt(test.b)}</select></div><div class="f"><span>포트</span><select data-act="t:p">${Object.entries(
      E.PORTS,
    )
      .map(([p, t]) => opt(p, `${p} ${t}`, test.p))
      .join("")}</select></div>
    <div class="bar"><button class="key" data-act="trun" ${test.a && test.b && test.a !== test.b ? "" : "disabled"}>확인</button></div>
    ${r ? `<div class="box ${r.ok ? "grn" : "red"}"><b>${r.ok ? "통신됩니다" : "막혔습니다"}</b><br>${esc(r.why)}</div>${r.hops.length ? `<ol>${r.hops.map((h) => `<li><b>${esc(h.name)}</b> (${esc(name(h.from))} → ${esc(name(h.to))})<br>${h.ok ? "통과" : "차단"}: ${esc(h.why)}</li>`).join("")}</ol>` : ""}${!r.ok && TEACH[r.code] ? `<details><summary>더보기</summary>${teach(r.code)}</details>` : ""}${r.ok && r.plain ? `<div class="box amb">80번 포트는 암호화되지 않습니다. 인터넷 구간에서는 443을 쓰세요.</div>` : ""}` : ""}
    <h3>서비스 상태</h3>${
      E.service(S)
        .map(
          (v) =>
            `<div class="box ${v.ok ? "grn" : "red"}"><b>${esc(v.name)} ${v.ok ? "정상" : "끊김"}</b><br><span class="sub">${esc(v.why)}</span></div>`,
        )
        .join("") || `<p class="sub">사용자와 WEB이 있어야 확인할 수 있습니다.</p>`
    }`;
  }
  let ideas = [];
  const teach = (c) =>
    TEACH[c]
      ? `<p><b>쉽게 말하면</b><br>${TEACH[c][0]}</p><p><b>${c === "leak" ? "그래서" : "이러면 열려요"}</b><br>${TEACH[c][1]}</p>`
      : "";
  let blocks = [];
  function whyList(R) {
    blocks = E.explain(HS(), R);
    if (!blocks.length) return "";
    return `<h3>왜 안 뚫렸나</h3><p class="sub">누르면 자세한 설명이 나오고, 그림에 막힌 자리가 표시됩니다.</p>${blocks
      .map(
        (
          b,
        ) => `<details class="why" data-k="${b.id}" ${hack.show === b.id ? "open" : ""}><summary><b>${esc(b.name)}</b> <span class="sub">${esc(b.code === "weak" ? "닿았지만 " + b.short : b.where + ", " + b.short)}</span></summary>
      ${b.from ? `<p><b>지나온 길</b><br>${[b.from, ...b.hops.map((h) => `${esc(h.name)} <span class="${h.ok ? "ok" : "no"}">${h.ok ? "통과" : "차단"}</span>`)].map((x, i) => (i ? x : esc(x))).join(" → ")}${b.ok ? ` → ${b.via ? esc(b.via) + " → " : ""}${esc(b.name)}` : ""}</p>` : ""}
      ${b.rows.length ? `<p><b>공격자가 해 본 것</b></p><ul>${b.rows.map((x) => `<li>${esc(x[0])}<br><span class="sub">${esc(x[1])}</span></li>`).join("")}</ul>` : ""}${teach(b.code)}</details>`,
      )
      .join("")}`;
  }
  // 고장 탭: 장비를 하나씩 꺼 봤을 때 서비스가 버티는지
  function pFail() {
    const v = E.outage(S),
      off = [...S.gws, ...S.nodes].filter((o) => o.off),
      mate = (o) => {
        const x = E.service(S).find((y) => y.id === o.id && y.mate);
        return x && `L4 스위치가 ${x.mate}에 대신 보냄`;
      },
      bad = v.filter((x) => !x.ok),
      row = (x) =>
        `<div class="box row"><div><span class="${x.ok ? "ok" : "no"}">${x.ok ? "버팀" : "멈춤"}</span> <b>${esc(x.name)}</b><br><span class="sub">${esc(x.why)}</span></div><button data-act="off:${x.id}">꺼 보기</button></div>`;
    return `<h2>이 장비가 꺼지면?</h2><p class="sub">해킹이 아니어도 장비는 고장 납니다. 하나씩 껐을 때 서비스가 버티는지 봅니다.</p>
    ${off.map((o) => `<div class="box ${E.dead(o) && !mate(o) ? "red" : "grn"} row"><div><b>${esc(o.name)} 꺼짐</b><br><span class="sub">${!E.dead(o) ? "예비 장비가 이어받음" : mate(o) || "예비 장비가 없음"}</span></div><button data-act="off:${o.id}">다시 켜기</button></div>`).join("")}
    ${
      !v.length
        ? `<div class="box amb">지금은 정상인 서비스가 없어 확인할 수 없습니다. 꺼진 장비를 켜거나 서비스를 먼저 이어 주세요.</div>`
        : `<div class="box ${bad.length ? "amb" : "grn"}">${bad.length ? `<b>${bad.length}대</b>는 하나만 꺼져도 서비스가 멈춥니다. 이런 곳을 단일 장애점이라고 합니다. 예비 장비를 두거나, WEB은 두 대로 늘려 L4 스위치로 나눠 보내세요.` : "어느 장비가 하나 꺼져도 서비스가 버팁니다."}</div>${bad.map(row).join("")}${v
            .filter((x) => x.ok)
            .map(row)
            .join("")}`
    }
    <button data-act="m:m11">연습문제: 하나가 꺼져도 버티기</button>`;
  }
  // 해킹된 장비가 자료를 밖으로 내보낼 수 있는지
  function outList(R) {
    const v = E.exfil(HS(), R);
    if (!v.length) return "";
    return `<h3>해킹된 장비가 자료를 밖으로 보낼 수 있나</h3><ul class="pl">${v.map((x) => `<li><span class="${x.r.ok ? "no" : "ok"}">${x.r.ok ? "열림" : "막힘"}</span> <b>${esc(x.name)}</b> <span class="sub">${esc(x.r.why)}</span></li>`).join("")}</ul><p class="sub">장비가 스스로 인터넷에 새로 접속하는 길만 봅니다. 해커가 들어온 접속에 답하는 척 빼내는 것은 이 방법으로 못 막습니다.</p>`;
  }
  function other(R) {
    const d = hack.starts.some((i) => (E.find(S, i) || {}).kind === "attacker") ? E.ddos(S) : [],
      m = E.ransom(S, R);
    if (!d.length && !m.length) return "";
    const row = (ok, t, w) =>
      `<li><span class="${ok ? "ok" : "no"}">${ok ? "버팀" : "피해"}</span> <b>${esc(t)}</b> <span class="sub">${w}</span></li>`;
    return `${d.length ? `<h3>디도스 공격이 온다면</h3><ul class="pl">${d.map((x) => row(x.ok, x.name, x.ok ? "길에 방어 장비가 있음" : "길에 디도스 방어나 CDN이 없어 멈출 수 있음")).join("")}</ul>` : ""}${m.length ? `<h3>랜섬웨어라면</h3><ul class="pl">${m.map((x) => row(x.ok, x.name, x.why)).join("")}</ul>` : ""}`;
  }
  function pHack() {
    const cand = S.nodes.filter((n) => n.kind === "attacker" || isHost(n));
    let h = `<h2>해킹 상황 보기</h2><p class="sub">공격이 시작되는 곳을 고르세요. 여러 개도 됩니다.</p>${cand.map((n) => chk("h:" + n.id, hack.starts.includes(n.id), esc(n.name) + (n.kind === "attacker" ? " (인터넷에서 공격 시작)" : " (이미 해킹된 상태에서 시작)"))).join("")}<h3>다른 장비의 약점</h3><label class="r"><input type="radio" name="hw" data-act="worst:0" ${hack.worst ? "" : "checked"}><span>지금 켜 둔 약점만</span></label><label class="r"><input type="radio" name="hw" data-act="worst:1" ${hack.worst ? "checked" : ""}><span>모든 서버에 약점이 있다고 가정<br><span class="sub">최악의 경우 어디까지 번지는지 봅니다. 구역과 방화벽이 얼마나 막아 주는지 보기 좋습니다.</span></span></label>`;
    if (!hack.on) return h;
    const w = E.whatIf(S, hack.starts, hack.worst),
      R = w.base,
      f = hack.first;
    ideas = w.list;
    const cell = (t, k) =>
      `<div><b>${f && f[k] !== R[k] ? `<span class="sub">${f[k]} →</span> ` : ""}${R[k]}</b><span class="c">${t}</span></div>`;
    h += `<div class="num">${cell("추가로 장악", "nOwn")}${cell("정보 유출", "nLeak")}${cell("접근 가능", "nTouch")}</div>${f && (f.nOwn !== R.nOwn || f.nLeak !== R.nLeak || f.nTouch !== R.nTouch) ? `<p class="sub">왼쪽 작은 숫자는 바꾸기 전 결과입니다. <button data-act="rebase">지금을 기준으로</button></p>` : ""}
    <h3>공격 순서</h3>${R.steps.length ? `<ol>${R.steps.map((t) => `<li><b>${esc(t.text)}</b>${t.det ? ` <span class="ok">관제가 탐지</span>` : ""}<br><span class="sub">${esc(t.why)}</span></li>`).join("")}</ol>` : `<div class="box grn">${R.nTouch ? "연결되는 곳은 있지만, 뚫을 수 있는 약점이 없어 퍼지지 않습니다." : "여기서 갈 수 있는 곳이 없어 퍼지지 않습니다. 방화벽 규칙이나 선이 없습니다."}</div>${hack.worst ? "" : `<button data-act="worst:1" class="key">모든 서버에 약점이 있다면?</button>`}`}
    ${R.siem && R.steps.some((t) => t.det) ? `<p class="sub">관제는 알려주기만 합니다. 막으려면 다른 조치가 필요합니다.</p>` : ""}
    ${S.nodes.some((n) => n.kind === "web" && R.owned.has(n.id)) ? `<div class="box amb">WEB이 장악되면 그때 로그인한 고객의 정보는 노출될 수 있습니다. 이 피해는 숫자에 넣지 않았습니다.</div>` : ""}
    ${whyList(R)}${outList(R)}${other(R)}<h3>바꿔 보기</h3>${ideas.length ? `<p class="sub">하나만 바꿨을 때의 결과입니다. 서비스가 끊기는 방법은 뺐습니다.</p>${ideas.map((x, i) => `<div class="box"><b>${esc(x.label)}</b> <span class="sub">${x.kind}</span><br>장악 ${R.nOwn} → <b>${x.own}</b>, 유출 ${R.nLeak} → <b>${x.leak}</b>, 접근 ${R.nTouch} → <b>${x.touch}</b><br><button data-act="idea:${i}">적용해 보기</button></div>`).join("")}` : `<p class="sub">${R.nOwn + R.nLeak ? "하나만 바꿔서는 나아지지 않습니다. 두 가지 이상을 같이 바꿔 보세요." : "퍼지는 곳이 없어 더 줄일 것이 없습니다."}</p>`}`;
    return h;
  }
  /* ----- 배우기: 기초 따라하기, 연습문제, 고장 찾기 ----- */
  const task = () => [...E.LESSONS, ...E.MISSIONS, ...E.FAULTS].find((x) => x.id === mission);
  const finish = (id) => {
    if (!done.has(id)) {
      done.add(id);
      store();
    }
  };
  function pMission() {
    const part = (t, sub, list, d) =>
      `<h3>${t} <span class="sub">${list.filter((x) => done.has(x.id)).length}/${list.length}</span></h3><p class="sub">${sub}</p>${list.map((x, i) => `<div class="box row"><div><b>${i + 1}. ${x.title}</b> ${done.has(x.id) ? `<span class="ok">완료</span>` : ""}<br><span class="sub">${d(x)}</span></div><button data-act="m:${x.id}">시작</button></div>`).join("")}`;
    return `<h2>배우기</h2><p class="sub">시작하면 지금 그림이 바뀝니다. 되돌리기로 돌아올 수 있습니다.</p>${part("기초 따라하기", "처음이면 여기부터 순서대로 해 보세요.", E.LESSONS, (x) => x.sum)}${part("연습문제", "배운 것으로 직접 구성해 봅니다.", E.MISSIONS, (x) => x.goal)}${part("고장 찾기", "증상만 보고 원인을 찾아 고칩니다.", E.FAULTS, (x) => x.goal)}`;
  }
  /* ----- 제출과 채점 ----- */
  // 자리만 옮긴 것은 같은 그림으로 본다
  const shape = () => JSON.stringify(S, (k, v) => (["x", "y", "w", "h"].includes(k) ? undefined : v));
  const showing = () => !!ans && ans.shape === shape();
  function submit() {
    const m = task(),
      v = Answers.grade(m, S),
      all = v.every((x) => x.ok);
    sub = { v, all, shape: shape() };
    if (all) {
      finish(m.id);
      tries[m.id] = 0;
      ans = null;
    } else tries[m.id] = (tries[m.id] || 0) + 1;
    draw();
    panel();
    $("#coach").scrollTop = 0;
    toast(all ? "정답입니다!" : `틀렸어요. 못 맞춘 조건이 ${v.filter((x) => !x.ok).length}개 있어요.`);
  }
  function openAnswer() {
    const a = Answers.solve(task());
    ans = { ...a, mine: JSON.stringify(S), shape: "" };
    coach();
    $("#coach").scrollTop = 0;
  }
  function showAnswer(on) {
    if (on) ans.mine = JSON.stringify(S);
    change(() => (S = on ? E.clone(ans.state) : JSON.parse(ans.mine)));
    if (on) ans.shape = shape();
    draw();
    coach();
    fit();
  }
  function taskCard(m, open, next, end) {
    const f = E.FAULTS.includes(m),
      n = tries[m.id] || 0,
      left = Math.max(0, Answers.TRIES - n),
      old = !!sub && !sub.all && sub.shape !== shape(),
      head = `<div class="ch"><span>${f ? "고장 찾기" : "연습문제"}</span><span class="life" aria-label="정답 보기까지 남은 기회 ${left}번">${sub && sub.all ? "" : `남은 기회 ${"●".repeat(left)}${"○".repeat(Answers.TRIES - left)}`}</span></div><b>${m.title}</b>`;
    if (ans)
      return `${head}<div class="res see">정답 보기</div><ol class="steps">${ans.steps.map((x) => `<li>${x}</li>`).join("")}</ol>${m.cause ? `<p>${m.cause}</p>` : ""}${showing() ? `<p class="sub">지금 보이는 그림이 정답 예시예요. 초록 테두리가 바뀐 곳이고, 누르면 설정을 볼 수 있어요.</p>` : ""}<div class="bar">${showing() ? `<button class="key" data-c="mine2">내 그림으로 돌아가기</button>` : `<button class="key" data-c="show">정답 그림 보기</button><button data-c="shut">정답 닫기</button>`}<button data-c="again">처음부터 직접 풀기</button><button data-c="list">목록</button></div>`;
    if (sub && sub.all)
      return `${head}<div class="res yes">○ 정답입니다!</div>${m.cause ? `<p>${m.cause}</p>` : ""}<ul class="mk">${sub.v.map((x) => `<li class="y"><b>○</b><span>${x.text}</span></li>`).join("")}</ul><div class="bar">${next(f ? E.FAULTS : E.MISSIONS)}${end}</div>`;
    const bad = sub ? sub.v.filter((x) => !x.ok).length : 0,
      list = sub
        ? `<ul class="mk ${old ? "old" : ""}">${sub.v.map((x) => `<li class="${x.ok ? "y" : "x"}"><b>${x.ok ? "○" : "✕"}</b><span>${x.text}${x.ok ? "" : `<br><em>${esc(x.why)}</em>`}</span></li>`).join("")}</ul>`
        : `<ul class="mk">${m
            .check(S)
            .map(([t], i) => `<li><b>${i + 1}</b><span>${t}</span></li>`)
            .join("")}</ul>`;
    return `${head}<p>${m.goal}</p>${
      !sub
        ? `<p class="sub">아래 조건을 모두 만족하게 고친 뒤 제출하세요.</p>`
        : old
          ? `<div class="res re">그림을 바꿨어요. 다시 제출해 보세요. 아래는 지난 결과예요.</div>`
          : `<div class="res no">✕ 틀렸어요. ${sub.v.length}개 중 ${bad}개를 못 맞췄어요.${sub.v.some((x) => x.at.length) ? " 그림의 빨간 테두리를 보세요." : ""}</div>`
    }${list}<details ${open ? "open" : ""}><summary>힌트 보기</summary><p>${m.hint}</p></details><div class="bar"><button class="key big" data-c="submit">제출하기</button>${left ? "" : `<button class="big" data-c="answer">정답 보기</button>`}${end}</div>${left ? `<p class="sub">${Answers.TRIES}번 틀리면 정답을 볼 수 있어요.</p>` : `<p class="sub">정답을 봐도 되고, 계속 풀어도 돼요.</p>`}`;
  }
  // 그림 위에 떠 있는 안내 카드. 어느 탭에 있어도 지금 할 일이 보인다
  function coach() {
    const c = $("#coach"),
      m = task();
    if (tour !== null) {
      const p = E.TOUR[tour],
        last = tour === E.TOUR.length - 1;
      c.hidden = false;
      c.innerHTML = `<div class="ch"><span>1분 체험</span><span>${tour + 1} / ${E.TOUR.length}</span></div><b>${p.t}</b><p>${p.d}</p><div class="bar">${tour ? `<button data-c="tour:${tour - 1}">이전</button>` : ""}${last ? `<button class="key" data-c="to:b1">기초부터 배우기</button><button data-c="free">직접 만져 보기</button>` : `<button class="key" data-c="tour:${tour + 1}">${p.next}</button>`}${undo.length ? `<button data-c="mine">내 그림으로 돌아가기</button>` : last ? "" : `<button data-c="free">건너뛰기</button>`}</div>`;
      return;
    }
    c.hidden = !m;
    if (!m) return;
    const open = c.querySelector("details[open]"),
      end = `<button data-c="again">처음부터</button><button data-c="list">목록</button>`,
      next = (list) => {
        const i = list.indexOf(m);
        return list[i + 1]
          ? `<button class="key" data-c="to:${list[i + 1].id}">다음: ${list[i + 1].title}</button>`
          : "";
      };
    if (m.steps) {
      const p = m.steps[step],
        ok = p.check ? p.check(S, { test, hack }) : p.quiz ? answer === p.quiz.ok : true,
        last = step === m.steps.length - 1;
      if (last && ok) finish(m.id);
      c.innerHTML = `<div class="ch"><span>기초 ${E.LESSONS.indexOf(m) + 1}. ${m.title}</span><span>${step + 1} / ${m.steps.length}</span></div><b>${p.t}</b>${p.quiz ? `<p>${p.quiz.q}</p><div class="qa">${p.quiz.a.map((a, i) => `<button data-c="ans:${i}" class="${answer === i ? (i === p.quiz.ok ? "right" : "wrong") : ""}">${a}</button>`).join("")}</div>${answer === null ? "" : `<p class="${ok ? "ok" : "no"}">${ok ? "맞아요. " + p.quiz.why : "다시 생각해 보세요."}</p>`}` : `<p>${p.d}</p>`}${p.check ? `<p class="${ok ? "ok" : "todo"}">${ok ? "잘했어요!" : "할 일이 남았어요. 해 보면 자동으로 확인돼요."}</p>` : ""}
      <div class="bar"><button data-c="back" ${step ? "" : "disabled"}>이전</button>${last ? (ok ? next(E.LESSONS) || `<button class="key" data-c="to:m1">연습문제 풀러 가기</button>` : "") : `<button class="key" data-c="next" ${ok ? "" : "disabled"}>다음</button>`}<button data-c="list">목록</button></div>`;
    } else {
      c.innerHTML = taskCard(m, open, next, end);
    }
  }
  function showTour(i) {
    // 처음 시작할 때만 지금 그림을 되돌리기에 넣어 둔다
    if (tour === null && !fresh) {
      undo.push(JSON.stringify(S));
      redo = [];
    }
    tour = i;
    mission = sel = wire = null;
    many = [];
    S = E.TOUR[i].make();
    test = { a: "", b: "", p: 443, r: null };
    hack = { on: false, starts: [], first: null, worst: false };
    if (E.TOUR[i].hack) startHack([S.nodes.find((n) => n.kind === "attacker").id]);
    tab = E.TOUR[i].hack ? "hack" : "set";
    after();
    fit();
    $("#panel").scrollTop = 0;
  }
  function coachAct(k, v) {
    if (k === "tour") return showTour(Number(v));
    if (k === "mine") return travel(undo, redo);
    if (k === "free") {
      tour = null;
      replace(E.EX.shop());
      return go("set");
    }
    if (k === "list") {
      mission = null;
      go("mission");
    } else if (k === "submit") submit();
    else if (k === "answer") openAnswer();
    else if (k === "show") showAnswer(true);
    else if (k === "mine2") showAnswer(false);
    else if (k === "shut") {
      ans = null;
      coach();
    } else if (k === "again") start(mission);
    else if (k === "to") start(v);
    else if (k === "ans") {
      answer = Number(v);
      coach();
    } else {
      step += k === "next" ? 1 : -1;
      answer = null;
      coach();
    }
  }
  function start(id) {
    mission = id;
    const x = task();
    replace(x.make(), id);
    go("set");
  }

  /* ----- 두 구성 비교 ----- */
  let kept = null;
  try {
    const t = localStorage.getItem(KEY + "-kept");
    kept = t ? E.parse(t) : null;
  } catch {
    /* 없으면 비워 둔다 */
  }
  const cmp = { a: "", b: "now", who: "attacker", worst: false };
  const SRC = {
    now: ["지금 그림", () => S],
    kept: ["보관한 그림", () => kept],
    oneroom: ["예제: 서점, 한 구역에 모두", E.EX.oneroom],
    shop: ["예제: 서점, 구역을 나눔", E.EX.shop],
    direct: ["예제: 리버스 프록시 없음", E.EX.direct],
    proxy: ["예제: 리버스 프록시 있음", E.EX.proxy],
    ticket: ["예제: WEB 두 대와 L4", E.EX.ticket],
    flat: ["예제: 모든 서버가 DMZ에", E.EX.flat],
    tier: ["예제: 기본 3단 구성", E.EX.tier],
    full: ["예제: 보안 장비 많음", E.EX.full],
  };
  const WHO = { attacker: "인터넷의 공격자", web: "WEB이 해킹됨", was: "WAS가 해킹됨", pc: "PC가 해킹됨" };
  function drawAs(state, starts, worst) {
    // 잠깐 상태를 바꿔 같은 방식으로 그린다
    const old = [S, sel, wire, tab, test, hack, tie, tying];
    [S, sel, wire, tab, test, hack, tie, tying] = [
      state,
      null,
      null,
      "hack",
      { r: null },
      { on: starts.length > 0, starts, worst, show: null },
      null,
      true,
    ];
    try {
      const bs = [
          ...S.zones.map((z) => [z.x, z.y, z.x + z.w, z.y + z.h]),
          ...[...S.nodes, ...S.gws].map((n) => [n.x - 80, n.y - 30, n.x + 80, n.y + 34]),
        ],
        m = (i, f) => f(...bs.map((b) => b[i])),
        x = m(0, Math.min) - 12,
        y = m(1, Math.min) - 12;
      return `<svg viewBox="${x} ${y} ${m(2, Math.max) + 12 - x} ${m(3, Math.max) + 12 - y}" role="img" aria-label="구성도">${mapSvg()}</svg>`;
    } finally {
      [S, sel, wire, tab, test, hack, tie, tying] = old;
    }
  }
  function compare() {
    if (!cmp.a) cmp.a = kept ? "kept" : "oneroom";
    if (cmp.a === "kept" && !kept) cmp.a = "oneroom";
    if (cmp.b === "kept" && !kept) cmp.b = "now";
    const side = (k) => {
      const s = E.clone(SRC[k][1]()),
        st = s.nodes.filter((n) => (cmp.who === "pc" ? E.is(n, "pc") : n.kind === cmp.who)).map((n) => n.id),
        c = cmp.worst ? E.worst(s) : s,
        R = E.attack(c, st),
        names = (ids) => [...ids].map((i) => E.find(s, i).name).join(", ") || "없음";
      return {
        s,
        st,
        R,
        svc: E.serviceOk(s),
        own: names([...R.owned.keys()].filter((i) => !st.includes(i))),
        leak: names(R.leaks.keys()),
        dd: E.ddos(s),
        n: s.nodes.length + s.gws.length,
      };
    };
    const A = side(cmp.a),
      B = side(cmp.b),
      pick = (id, cur) =>
        `<select data-cmp="${id}" aria-label="비교할 구성">${Object.entries(SRC)
          .filter(([k]) => k !== "kept" || kept)
          .map(([k, x]) => opt(k, x[0], cur))
          .join("")}</select>`;
    const none = (x) => !x.st.length,
      row = (t, f, better) => {
        const a = none(A) && better ? null : f(A),
          b = none(B) && better ? null : f(B),
          w = better && a !== null && b !== null && a[0] !== b[0] ? (a[0] < b[0] ? 0 : 1) : -1,
          td = (v, i) =>
            `<td class="${w === i ? "ok" : ""}">${v === null ? "시작할 장비 없음" : `<b>${v[1]}</b>${v[2] ? `<br><span class="sub">${esc(v[2])}</span>` : ""}`}</td>`;
        return `<tr><th>${t}</th>${td(a, 0)}${td(b, 1)}</tr>`;
      };
    const dA = A.R.nOwn + A.R.nLeak,
      dB = B.R.nOwn + B.R.nLeak,
      sum =
        none(A) || none(B)
          ? "한쪽에 시작할 장비가 없어 비교할 수 없습니다. 다른 상황을 골라 보세요."
          : dA === dB
            ? "이 상황에서는 피해 크기가 같습니다. 다른 상황을 골라 보세요."
            : `${dA > dB ? "오른쪽" : "왼쪽"} 구성의 피해가 더 작습니다. 장악 ${A.R.nOwn}대 / ${B.R.nOwn}대, 정보 유출 ${A.R.nLeak}곳 / ${B.R.nLeak}곳`;
    $("#cmpbody").innerHTML =
      `<div class="ctop"><h2>두 구성 비교</h2><label>상황 <select data-cmp="who">${Object.entries(WHO)
        .map(([k, t]) => opt(k, t, cmp.who))
        .join(
          "",
        )}</select></label><label><input type="checkbox" data-cmp="worst" ${cmp.worst ? "checked" : ""}> 모든 서버에 약점이 있다고 가정</label><span class="sp"></span><button data-cmp="keep">지금 그림 보관</button><button data-cmp="print">인쇄</button><button data-cmp="close" class="key">닫기</button></div>
    <p class="sum"><b>${sum}</b></p><div class="two"><div>${pick("a", cmp.a)}${drawAs(A.s, A.st, cmp.worst)}</div><div>${pick("b", cmp.b)}${drawAs(B.s, B.st, cmp.worst)}</div></div>
    <table><tbody>${row("추가로 장악", (x) => [x.R.nOwn, x.R.nOwn + "대", x.own], 1)}${row("정보 유출", (x) => [x.R.nLeak, x.R.nLeak + "곳", x.leak], 1)}${row("서비스", (x) => [0, x.svc ? "정상" : "끊김"])}${row("디도스 방어", (x) => [0, !x.dd.length ? "해당 없음" : x.dd.every((d) => d.ok) ? "있음" : "없음"])}${row(
      "하나만 꺼져도 멈추는 곳",
      (x) => {
        const v = E.outage(x.s).filter((o) => !o.ok);
        return [0, x.svc ? v.length + "곳" : "확인 불가", v.map((o) => o.name).join(", ")];
      },
    )}${row("장비 수", (x) => [0, x.n + "개"])}</tbody></table><p class="sub">단순하게 만든 연습용 계산입니다. 실제 시스템의 안전을 증명하지 않습니다. '지금 그림 보관'을 눌러 두고 그림을 바꾼 뒤 다시 비교하면 바꾸기 전후를 볼 수 있습니다.</p>`;
  }
  function panel() {
    const o = sel && E.find(S, sel),
      p = $("#panel"),
      foc = document.activeElement && p.contains(document.activeElement) ? document.activeElement.dataset.act : null,
      top = p.scrollTop,
      open = p.querySelector("details[open]:not(.why)");
    document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === tab));
    p.innerHTML =
      tab === "test"
        ? pTest()
        : tab === "hack"
          ? pHack()
          : tab === "fail"
            ? pFail()
            : tab === "mission"
              ? pMission()
              : wire
                ? pWire(wire)
                : many.length
                  ? pMany()
                  : !o
                    ? guide()
                    : S.nodes.includes(o)
                      ? pNode(o)
                      : S.gws.includes(o)
                        ? pGw(o)
                        : pZone(o);
    if (open && p.querySelector("details:not(.why)")) p.querySelector("details:not(.why)").open = true;
    coach();
    p.scrollTop = top;
    if (foc) {
      const e = [...p.querySelectorAll("[data-act]")].find((x) => x.dataset.act === foc);
      if (e) e.focus({ preventScroll: true });
    }
  }
  function pMany() {
    const l = many.map((id) => E.find(S, id)),
      left = S.nodes.filter((n) => many.includes(n.zone) && !many.includes(n.id));
    return `<h2>${l.length}개 골랐어요</h2><div class="bar"><button data-act="delmany" class="key">고른 ${l.length}개 지우기</button><button data-act="unpick">고르기 취소</button></div><p class="sub">Delete 키로도 지워집니다. 잘못 지우면 '되돌리기' 한 번으로 모두 돌아와요.</p>${left.length ? `<p class="warn">구역만 지우면 안에 있던 장비 ${left.length}개는 구역 밖에 남아요.</p>` : ""}${l.some((o) => S.nodes.includes(o) && o.zone && !E.isNet(S, o.zone)) ? `<h3>VLAN 한꺼번에 정하기</h3><div class="f"><span>번호</span><select data-act="vlanmany"><option value="?" selected disabled>고르기</option>${vlanOpt(null, "나누지 않음").replace(" selected", "")}</select></div>` : ""}<ul class="pl">${l.map((o) => `<li>${esc(o.name)}${S.zones.includes(o) ? ` <span class="sub">(구역)</span>` : ""}</li>`).join("")}</ul><p class="sub">Shift를 누른 채 장비를 누르면 하나씩 더하거나 뺄 수 있어요.</p>`;
  }
  function wireAct(k, v) {
    const w = wire;
    if (!w) return;
    if (k === "wdel") {
      change(() => {
        if (w.t === "g") E.unlink(S, w.a, w.b);
        else if (w.t === "c") E.find(S, w.a).calls = E.find(S, w.a).calls.filter((c) => c.id !== w.b);
        else E.find(S, w.a).up = null;
      });
      toast("선을 끊었어요.");
    }
    if (k === "wins" && v) splice(v, w);
    if (k === "callport") change(() => (callOf(w).port = Number(v)));
    if (k === "callup") {
      const p = callOf(w).port;
      change(() => {
        const a = E.find(S, w.a);
        a.calls = a.calls.filter((c) => c.id !== w.b);
        a.up = { id: w.b, port: p };
        wire = { t: "u", a: w.a, b: w.b };
      });
      toast("서비스 요청을 이쪽으로 넘기게 했어요.");
    }
    if (k === "wcheck") {
      const p = w.t === "c" ? callOf(w).port : E.find(S, w.a).up.port;
      test = { a: w.a, b: w.b, p, r: E.reach(S, w.a, w.b, p) };
      go("test");
    }
  }
  function splice(kind, w, at) {
    // 선 중간에 장비 끼우기
    const a = E.find(S, w.a),
      b = E.find(S, w.b),
      e = edge(a, b),
      busy = (x, y) => [...S.nodes, ...S.gws].some((o) => Math.abs(o.x - x) < NW + 4 && Math.abs(o.y - y) < NH + 8),
      m = at || [(a.x + e[0]) / 2, (a.y + e[1]) / 2].map(Math.round);
    let p = m;
    if (busy(...m))
      p = [70, -70, 140, -140, 210, -210].map((d) => [m[0], m[1] + d]).find((q) => q[1] > 30 && !busy(...q)) || m;
    let g;
    change(() => {
      g = E.newGw(kind, uniq(S.gws, E.GW[kind].name), p[0], p[1], []);
      S.gws.push(g);
      E.insert(S, w.a, w.b, g.id);
      sel = g.id;
      wire = null;
    });
    go("set");
    toast(
      E.GW[kind].mode === "rule"
        ? `${E.josa(g.name, "을", "를")} 넣었어요. 규칙이 비어 있어 모두 막힙니다. 규칙을 넣어 주세요.`
        : `${a.name}와(과) ${b.name} 사이에 ${E.josa(g.name, "을", "를")} 넣었어요.`.replace(
            `${a.name}와(과)`,
            E.josa(a.name, "과", "와"),
          ),
    );
  }
  function connect(aId, bId) {
    // 선 잇기: 무엇과 무엇을 잇느냐에 따라 뜻이 다름
    const a = E.find(S, aId),
      b = E.find(S, bId);
    if (!a || !b || a === b) return;
    const ga = S.gws.includes(a),
      gb = S.gws.includes(b),
      za = S.zones.includes(a),
      zb = S.zones.includes(b);
    const lk = (g, t) => {
      if (g.links.includes(t.id)) return toast("이미 이어져 있어요.");
      change(() => E.link(S, g.id, t.id));
      wire = { t: "g", a: g.id, b: t.id };
      sel = null;
      go("set");
      toast(`${g.name} ─ ${t.name} 이었어요.`);
    };
    if (ga && (gb || zb)) return lk(a, b);
    if (gb && za) return lk(b, a);
    if (ga || gb) {
      const g = ga ? a : b,
        n = ga ? b : a,
        z = E.find(S, n.zone);
      if (!z) return toast(`${E.josa(n.name, "을", "를")} 먼저 구역 안에 놓아 주세요.`);
      if (g.links.includes(z.id))
        return toast(
          `${E.josa(n.name, "은", "는")} ${z.name}에 있어서 이미 ${E.josa(g.name, "과", "와")} 이어져 있어요.`,
        );
      lk(g, z);
      return toast(`${n.name}이(가) 있는 ${z.name}에 이었어요.`.replace(`${n.name}이(가)`, E.josa(n.name, "이", "가")));
    }
    if (za || zb) return toast("구역끼리는 바로 이을 수 없어요. 사이에 방화벽이나 라우터를 놓고 이어 주세요.");
    if (E.uses(a, b)) {
      wire = { t: a.up && a.up.id === bId ? "u" : "c", a: aId, b: bId };
      sel = null;
      go("set");
      return toast("이미 이어져 있어요.");
    }
    // 이미 다음 서버가 있으면 지우지 않고 통신 선을 하나 더 긋는다. 문제를 푸는 중에는 다음 서버를 바꾼다
    if (E.KINDS[a.kind].fwd && ["web", "proxy", "apigw", "was", "db"].includes(b.kind) && (!a.up || mission)) {
      change(() => {
        E.find(S, aId).up = {
          id: bId,
          port: b.kind === "db" ? 3306 : b.ports.find((p) => [443, 8080, 80].includes(p)) || 443,
        };
      });
      wire = { t: "u", a: aId, b: bId };
      sel = null;
      go("set");
      return toast(`${E.josa(a.name, "이", "가")} ${b.name}에 요청을 넘기게 했어요.`);
    }
    if (!b.ports.length)
      return toast(`${E.josa(b.name, "은", "는")} 접속을 받는 장비가 아니에요. 구역 안에 놓아두면 됩니다.`);
    if (a.kind === "attacker") {
      test = { a: aId, b: bId, p: b.ports[0], r: E.reach(S, aId, bId, b.ports[0]) };
      go("test");
      return toast("이 둘은 통신이 되는지 확인해 드릴게요.");
    }
    const port = E.KINDS[a.kind].fwd ? b.ports.find((p) => [443, 8080, 80].includes(p)) || b.ports[0] : b.ports[0];
    change(() => {
      const n = E.find(S, aId);
      n.calls = [...(n.calls || []), { id: bId, port }];
    });
    wire = { t: "c", a: aId, b: bId };
    sel = null;
    go("set");
    toast(
      quiet() || E.reach(S, aId, bId, port).ok
        ? `${E.josa(a.name, "과", "와")} ${b.name} 사이에 선을 그었어요.`
        : "선을 그었어요. 지금은 막혀 있으니 오른쪽에서 이유를 확인하세요.",
    );
  }
  function go(t) {
    tab = t;
    if (sel || wire) many = [];
    fold("noside", false);
    draw();
    panel();
    $("#panel").scrollTop = 0;
  }
  function startHack(ids) {
    hack.starts = ids;
    hack.show = null;
    hack.on = ids.length > 0;
    hack.first = hack.on ? E.attack(HS(), ids) : null;
  }

  function act(a, el) {
    const [k, i, f] = a.split(":"),
      v = el.type === "checkbox" ? el.checked : el.value,
      id = sel;
    if (["wdel", "wins", "wcheck", "callport", "callup"].includes(k)) return wireAct(k, v);
    const mod = (fn) => change(() => fn(E.find(S, id)));
    const toggle = (arr, x) => (v ? [...new Set([...arr, x])] : arr.filter((y) => y !== x));
    (
      ({
        name: () =>
          mod((o) => {
            o.name = v.trim() || o.name;
          }),
        vlan: () =>
          mod((o) => {
            o.vlan = Number(v) || null;
          }),
        vlanmany: () =>
          change(() =>
            many.forEach((x) => {
              const o = E.find(S, x);
              if (S.nodes.includes(o)) o.vlan = Number(v) || null;
            }),
          ),
        callsee: () => {
          wire = { t: "c", a: id, b: i };
          sel = null;
          go("set");
        },
        role: () =>
          mod((o) => {
            o.role = v;
          }),
        del: () => remove([id]),
        delmany: () => removeMany(),
        unpick: () => {
          many = [];
          setPicking(false);
          panel();
        },
        see: () => {
          sel = i;
          wire = null;
          go("set");
          $("#panel").scrollTop = 0;
        },
        move: () => {
          let p;
          mod((o) => {
            p = E.seat(S, E.find(S, i), id);
            if (p) Object.assign(o, { x: p[0], y: p[1], zone: i, vlan: null });
          });
          if (!p) return toast("그림 끝에 닿아 더 넓힐 수 없어요. 구역을 왼쪽이나 위로 옮겨 주세요.");
          seen(E.find(S, i));
          toast("옮겼어요. 통신이 필요한 장비라면 방화벽 규칙도 확인해 주세요.");
        },
        size: () => {
          let ok;
          mod((o) => {
            ok = E.grow(S, o, o.w + (i === "w" ? 170 : 0), o.h + (i === "h" ? 60 : 0));
          });
          if (!ok) return toast("그림 끝에 닿아 더 넓힐 수 없어요. 구역을 왼쪽이나 위로 옮겨 주세요.");
          fit();
        },
        port: () =>
          mod((o) => {
            o.ports = toggle(o.ports, Number(i));
          }),
        weak: () =>
          mod((o) => {
            o.weak[i] = v;
          }),
        log: () =>
          mod((o) => {
            o.log = v;
          }),
        waf: () =>
          mod((o) => {
            o.waf = v;
          }),
        mfa: () =>
          mod((o) => {
            o.mfa = v;
          }),
        off: () =>
          change(() => {
            const o = E.find(S, i);
            o.off = !o.off;
          }),
        ha: () =>
          change(() => {
            E.find(S, i).ha = v;
          }),
        link: () => mod((o) => (v ? E.link(S, o.id, i) : E.unlink(S, o.id, i))),
        tls: () =>
          mod((o) => {
            o.tls = v;
          }),
        def: () =>
          mod((o) => {
            o.def[i] = v;
          }),
        up: () =>
          mod((o) => {
            const t = E.find(S, v);
            o.up = t
              ? { id: v, port: t.kind === "db" ? 3306 : t.ports.find((p) => [443, 8080, 80].includes(p)) || 443 }
              : null;
          }),
        upport: () =>
          mod((o) => {
            o.up.port = Number(v);
          }),
        radd: () =>
          mod((o) =>
            o.rules.push(
              E.allow(
                "any",
                (S.nodes.find((n) => isHost(n) && o.links.includes(n.zone) && !E.isNet(S, n.zone)) || { id: "any" }).id,
                443,
              ),
            ),
          ),
        rdel: () => mod((o) => o.rules.splice(i, 1)),
        rup: () => mod((o) => o.rules.splice(i - 1, 0, o.rules.splice(i, 1)[0])),
        r: () =>
          mod((o) => {
            o.rules[i][f] = f === "port" && v !== "any" ? Number(v) : v;
          }),
        nadd: () =>
          mod((o) => {
            const n =
              S.nodes.find((x) => ["proxy", "apigw", "web"].includes(x.kind) && !o.nat.some((y) => y.node === x.id)) ||
              S.nodes.find((x) => isHost(x) && x.zone && !E.isNet(S, x.zone));
            if (n) o.nat.push({ node: n.id, port: 443 });
            else toast("먼저 서버를 추가해 주세요.");
          }),
        ndel: () => mod((o) => o.nat.splice(i, 1)),
        n: () =>
          mod((o) => {
            o.nat[i][f] = f === "port" ? Number(v) : v;
          }),
        hackme: () => {
          startHack([id]);
          go("hack");
        },
        t: () => {
          test[i] = i === "p" ? Number(v) : v;
          test.r = null;
          draw();
          panel();
        },
        trun: () => {
          test.r = E.reach(S, test.a, test.b, test.p);
          draw();
          panel();
        },
        h: () => {
          startHack(toggle(hack.starts, i));
          draw();
          panel();
        },
        worst: () => {
          hack.worst = i === "1";
          startHack(hack.starts);
          draw();
          panel();
        },
        rebase: () => {
          hack.first = E.attack(HS(), hack.starts);
          panel();
        },
        idea: () => {
          const x = ideas[i];
          undo.push(JSON.stringify(S));
          redo = [];
          S = x.state;
          after();
          toast(`적용했어요: ${x.label}`);
        },
        m: () => start(i),
        tour: () => showTour(0),
      })[k] || (() => {})
    )();
  }
  function remove(ids) {
    const keep = (o) => !ids.includes(o.id);
    change(() => {
      S.nodes = S.nodes.filter(keep);
      S.gws = S.gws.filter(keep);
      S.zones = S.zones.filter(keep); // 남은 장비의 구역과 선은 tidy가 정리한다
    });
  }
  function removeMany() {
    const n = many.length;
    remove(many);
    setPicking(false);
    toast(`${n}개를 지웠어요. 되돌리기를 누르면 모두 돌아와요.`);
  }

  /* ----- 장비 추가 ----- */
  const grp = (src, t, l) =>
    Object.entries(src)
      .filter((x) => x[1].group === l)
      .map(([k, m]) => [`${t}:${k}`, m.name, m.ic, m]);
  const PAL = [
    [
      "구역",
      Object.entries(ROLE)
        .sort((a, b) => (a[0] === "internet") - (b[0] === "internet"))
        .map(([k, r]) => ["zone:" + k, r[0], "zone", { desc: "장비를 담는 네트워크 구역입니다.", fx: "-", ex: "" }]),
    ],
    ...[...new Set(Object.values(E.GW).map((m) => m.group))]
      .sort((a, b) => (b === "길목 보안 장비") - (a === "길목 보안 장비"))
      .map((t) => [t, grp(E.GW, "gw", t)]),
    ...["서버", "사람·단말", "접근·계정 보안", "단말·데이터 보안", "탐지·관리"].map((t) => [
      t,
      grp(E.KINDS, "node", t),
    ]),
  ];
  $("#pal").innerHTML =
    `<input type="text" id="find" placeholder="장비 찾기" aria-label="장비 찾기">` +
    PAL.map(
      ([t, l], i) =>
        `<details ${i < 2 || t === "서버" ? "open" : ""}><summary>${t} <span>${l.length}</span></summary>${l.map(([a, n, ic, m]) => `<button data-add="${a}" draggable="true" title="${esc(m.desc + (m.fx ? "" : " (설명용)") + (a[0] === "z" ? "" : "\n놓을 자리: " + Guide.of(a.split(":")[1]).at))}"><svg width="16" height="16" viewBox="0 0 16 16">${icon(ic)}</svg><span>${n}</span>${m.fx ? "" : `<i>설명용</i>`}</button>`).join("")}</details>`,
    ).join("") +
    `<p class="sub" id="nof" hidden>찾는 장비가 없어요.</p>`;
  const wasOpen = [...document.querySelectorAll("#pal details")].map((d) => d.open);
  $("#find").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase().replace(/\s/g, "");
    let any = false;
    document.querySelectorAll("#pal details").forEach((d, i) => {
      let hit = false;
      d.querySelectorAll("button").forEach((b, j) => {
        const [a, n, , m] = PAL[i][1][j],
          ok = !q || `${n}${a.split(":")[1]}${m.ex}${m.desc}`.toLowerCase().replace(/\s/g, "").includes(q);
        b.hidden = !ok;
        hit = hit || ok;
      });
      d.hidden = !hit;
      d.open = q ? hit : wasOpen[i];
      any = any || hit;
    });
    $("#nof").hidden = any;
  });
  const zoneAt = (x, y) => [...S.zones].reverse().find((z) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h);
  const uniq = (list, n) => {
    let k = 2,
      t = n;
    while (list.some((o) => o.name === t)) t = `${n} ${k++}`;
    return t;
  };
  function freeSpot(kind) {
    // 빈 자리 찾기
    const z =
        kind === "node"
          ? S.zones.find((q) => q.id === sel) || S.zones.find((q) => q.id === (E.find(S, sel) || {}).zone)
          : null,
      busy = (x, y, w, h) => [...S.nodes, ...S.gws].some((o) => Math.abs(o.x - x) < w && Math.abs(o.y - y) < h);
    const p = z && E.seat(S, z);
    if (p) return p;
    for (let y = 60; y < 780; y += 30)
      for (let x = 90; x < 1330; x += 30)
        if (
          !busy(x, y, NW + 10, NH + 14) &&
          !S.zones.some((q) => x > q.x - 80 && x < q.x + q.w + 80 && y > q.y - 40 && y < q.y + q.h + 40)
        )
          return [x, y];
    for (let y = 860; y < 1280; y += 60)
      for (let x = 90; x < 2100; x += 170)
        if (!busy(x, y, NW + 10, NH + 5)) {
          setTimeout(fit);
          return [x, y];
        }
    return [700, 780];
  }
  function nearWire([x, y]) {
    // 놓은 자리 바로 밑의 선
    if (S.zones.some((z) => x > z.x && x < z.x + z.w && y > z.y && y < z.y + z.h)) return null;
    const d = ({ a, b }) => {
      const e = edge(a, b),
        vx = e[0] - a.x,
        vy = e[1] - a.y,
        k = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy || 1)));
      return Math.hypot(x - a.x - vx * k, y - a.y - vy * k);
    };
    const best = wires()
      .map((w) => [d(w), w])
      .sort((p, q) => p[0] - q[0])[0];
    return best && best[0] < 26 ? { t: "g", a: best[1].a.id, b: best[1].b.id } : null;
  }
  function add(a, at) {
    const [t, k] = a.split(":");
    if (t === "gw") {
      const w = at ? nearWire(at) : wire && wire.t === "g" ? wire : null;
      if (w) return splice(k, w, at);
    }
    let o;
    change(() => {
      if (t === "zone") {
        const { w, h } = E.ZONE;
        let p = at && [at[0] - w / 2, at[1] - h / 2];
        if (!p) {
          p = [1180, 600];
          // 구역 사이에 방화벽 놓을 자리를 남긴다
          outer: for (let y = 30; y < 1040; y += 30)
            for (let x = 30; x < 1200; x += 30)
              if (
                !S.zones.some(
                  (q) => x < q.x + q.w + 220 && x + w + 220 > q.x && y < q.y + q.h + 120 && y + h + 120 > q.y,
                ) &&
                !S.gws.some((g) => g.x > x - 70 && g.x < x + w + 70 && g.y > y - 35 && g.y < y + h + 35)
              ) {
                p = [x, y];
                break outer;
              }
        }
        o = E.newZone(
          uniq(S.zones, ROLE[k][0]),
          k,
          Math.max(0, Math.min(p[0], 2200 - w)),
          Math.max(0, Math.min(p[1], 1300 - h)),
          w,
          h,
        );
        S.zones.push(o);
      } else {
        const [x, y] = at || freeSpot(t);
        if (t === "gw") {
          o = E.newGw(k, uniq(S.gws, E.GW[k].name), x, y, []);
          S.gws.push(o);
        } else {
          o = E.newNode(k, uniq(S.nodes, E.KINDS[k].name), x, y, (zoneAt(x, y) || {}).id || null);
          S.nodes.push(o);
          if (o.zone) E.hold(S, E.find(S, o.zone), o);
        }
      }
      sel = o.id;
      wire = null;
    });
    seen(E.find(S, o.zone) || o);
    go("set");
  }
  $("#pal").addEventListener("click", (e) => {
    const b = e.target.closest("[data-add]");
    if (b) add(b.dataset.add);
  });
  $("#pal").addEventListener("dragstart", (e) => {
    const b = e.target.closest("[data-add]");
    if (b) e.dataTransfer.setData("text/plain", b.dataset.add);
  });
  const cv = $("#cv"),
    pt = (e) => {
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(cv.getScreenCTM().inverse());
      return [Math.round(p.x), Math.round(p.y)];
    };
  cv.addEventListener("dragover", (e) => e.preventDefault());
  cv.addEventListener("drop", (e) => {
    e.preventDefault();
    const a = e.dataTransfer.getData("text/plain");
    if (PAL.some((g) => g[1].some((x) => x[0] === a))) add(a, pt(e));
  });

  /* ----- 선 잇기, 확대 ----- */
  const hitAt = (x, y) =>
    [...S.nodes, ...S.gws].reverse().find((o) => Math.abs(o.x - x) <= NW / 2 + 4 && Math.abs(o.y - y) <= NH / 2 + 4) ||
    zoneAt(x, y);
  let pan = null;
  function setPicking(on) {
    if (on && (tying || tie)) setTying(false);
    picking = on;
    box = null;
    $("#pick").setAttribute("aria-pressed", on);
    if (on) {
      sel = wire = null;
      panel();
      toast("고를 것들을 드래그로 감싸세요. 끝내려면 Esc.");
    }
    draw();
  }
  $("#pick").addEventListener("click", () => {
    if (picking) many = [];
    setPicking(!picking);
    panel();
  });
  function setTying(on) {
    if (on) {
      many = [];
      if (picking) setPicking(false);
    }
    tying = on;
    tie = null;
    $("#tie").setAttribute("aria-pressed", on);
    draw();
    if (on) toast("이을 두 곳을 차례로 누르거나 끌어다 놓으세요. 끝내려면 Esc.");
  }
  $("#tie").addEventListener("click", () => setTying(!tying));
  $("#zin").addEventListener("click", () => zoom(0.8));
  $("#zout").addEventListener("click", () => zoom(1.25));
  $("#zfit").addEventListener("click", fit);
  $("#flows").addEventListener("change", (e) => {
    flows = e.target.checked;
    draw();
  });
  cv.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      zoom(e.deltaY > 0 ? 1.12 : 0.89, ...pt(e));
    },
    { passive: false },
  );

  /* ----- 끌기 ----- */
  cv.addEventListener("pointerdown", (e) => {
    const ds = e.target.dataset || {},
      cap = () => {
        try {
          cv.setPointerCapture(e.pointerId);
        } catch {
          /* 일부 브라우저는 무시 */
        }
      };
    if (picking || (e.shiftKey && !tying)) {
      e.preventDefault(); // 글자가 같이 선택되지 않게
      if (document.activeElement) document.activeElement.blur(); // 바로 Delete 키를 쓸 수 있게
      if (sel && e.shiftKey && !many.length) many = [sel]; // 이미 고른 장비에 더하기
      sel = wire = null;
      box = { x: pt(e)[0], y: pt(e)[1], to: null, add: e.shiftKey, old: many };
      cap();
      draw();
      return;
    }
    many = [];
    if (ds.tie) {
      tie = { id: ds.tie, x: pt(e)[0], y: pt(e)[1], to: null, once: true };
      cap();
      return;
    }
    if (tying) {
      const h = hitAt(...pt(e));
      if (tie && !tie.drag && h && h.id !== tie.id) {
        const f = tie.id;
        tie = null;
        connect(f, h.id);
        draw();
        return;
      }
      tie = h ? { id: h.id, x: pt(e)[0], y: pt(e)[1], to: null, drag: true } : null;
      cap();
      draw();
      return;
    }
    if (ds.w) {
      const [t, a, b] = ds.w.split("|");
      wire = { t, a, b };
      sel = null;
      go("set");
      return;
    }
    const size = ds.size,
      g = e.target.closest("[data-id]"),
      id = size || (g && g.dataset.id);
    if (!id) {
      sel = null;
      wire = null;
      pan = { cx: e.clientX, cy: e.clientY, v: { ...V } };
      cap();
      draw();
      if (tab === "set") panel();
      return;
    }
    wire = null;
    const o = E.find(S, id),
      [x, y] = pt(e);
    sel = id;
    if (tab !== "hack" && tab !== "mission") tab = "set";
    drag = {
      id,
      size: !!size,
      x,
      y,
      before: JSON.stringify(S),
      o: { ...o },
      kids: S.zones.includes(o) ? S.nodes.filter((n) => n.zone === id).map((n) => [n.id, n.x, n.y]) : [],
      moved: false,
    };
    try {
      cv.setPointerCapture(e.pointerId);
    } catch {
      /* 일부 브라우저는 무시 */
    }
    draw();
    panel();
  });
  cv.addEventListener("pointermove", (e) => {
    if (box) {
      const p = pt(e);
      if (!box.to && Math.hypot(p[0] - box.x, p[1] - box.y) < 6) return;
      box.to = p;
      many = [...new Set([...(box.add ? box.old : []), ...inside(box)])];
      draw();
      return;
    }
    if (tie && (tie.once || tie.drag)) {
      const p = pt(e);
      if (tie.to || Math.hypot(p[0] - tie.x, p[1] - tie.y) > 6) {
        tie.to = p;
        draw();
      }
      return;
    }
    if (pan) {
      const k = 1 / cv.getScreenCTM().a;
      V = { ...pan.v, x: pan.v.x - (e.clientX - pan.cx) * k, y: pan.v.y - (e.clientY - pan.cy) * k };
      view();
      return;
    }
    if (!drag) return;
    const [x, y] = pt(e),
      dx = x - drag.x,
      dy = y - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    const o = E.find(S, drag.id),
      lim = (v, a, b) => Math.max(a, Math.min(b, v)),
      snap = (v) => Math.round(v / 5) * 5;
    if (drag.size) {
      o.w = snap(lim(drag.o.w + dx, 150, 2200 - o.x));
      o.h = snap(lim(drag.o.h + dy, 100, 1300 - o.y));
    } else if (S.zones.includes(o)) {
      o.x = snap(lim(drag.o.x + dx, 0, 2200 - o.w));
      o.y = snap(lim(drag.o.y + dy, 0, 1300 - o.h));
      drag.kids.forEach(([id, a, b]) => Object.assign(E.find(S, id), { x: a + o.x - drag.o.x, y: b + o.y - drag.o.y }));
    } else {
      o.x = snap(lim(drag.o.x + dx, 80, 2120));
      o.y = snap(lim(drag.o.y + dy, 28, 1270));
    }
    draw();
  });
  const drop = (e) => {
    pan = null;
    if (box) {
      const b = box,
        h = !b.to && hitAt(b.x, b.y);
      box = null;
      if (e.type !== "pointerup") many = b.old;
      else if (h) many = flip(h.id);
      else if (!b.to && !b.add) many = [];
      if (b.to && !many.length) toast("고른 것이 없어요. 장비에 닿게 드래그해 주세요.");
      if (many.length) go("set");
      else {
        draw();
        panel();
      }
      return;
    }
    if (tie && (tie.once || tie.drag)) {
      const t = tie,
        h = t.to && e.type === "pointerup" ? hitAt(...pt(e)) : null;
      if (t.to) {
        tie = null;
        if (h && h.id !== t.id) connect(t.id, h.id);
        else if (!h) toast("장비나 구역 위에서 놓아 주세요.");
        draw();
      } else if (t.once) {
        tie = null;
        setTying(true);
        tie = { id: t.id };
        draw();
      } else {
        t.drag = false;
        draw();
      }
      return;
    }
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.moved) return;
    S.nodes.forEach((n) => {
      if (n.id === d.id || d.size) {
        const z = zoneAt(n.x, n.y),
          was = n.zone;
        n.zone = z ? z.id : null;
        if (n.zone !== was) n.vlan = null; // 옮긴 곳의 번호를 따른다
        if (z && !d.size) E.hold(S, z, n);
      }
    });
    tour = null;
    undo.push(d.before);
    redo = [];
    after();
  };
  cv.addEventListener("pointerup", drop);
  cv.addEventListener("pointercancel", drop);
  cv.addEventListener("keydown", (e) => {
    const g = e.target.closest("[data-id]");
    if (g && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      wire = null;
      if (picking || (e.shiftKey && !tying)) {
        if (sel && !many.length) many = [sel];
        sel = null;
        many = flip(g.dataset.id);
        return go("set");
      }
      many = [];
      if (tying) {
        if (tie) {
          const f = tie.id;
          tie = null;
          connect(f, g.dataset.id);
        } else {
          tie = { id: g.dataset.id };
          draw();
        }
      } else {
        sel = g.dataset.id;
        go("set");
      }
    }
  });
  document.addEventListener("keydown", (e) => {
    if ($("#cmpdlg").open) return;
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== "checkbox") return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.shiftKey ? travel(redo, undo) : travel(undo, redo);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      travel(redo, undo);
    } else if (e.key === "Delete" && wire) wireAct("wdel");
    else if (e.key === "Delete" && sel) remove([sel]);
    else if (e.key === "Delete" && many.length && !box) removeMany();
    else if (e.key === "Escape") {
      if (tying || tie) setTying(false);
      else {
        sel = wire = null;
        many = [];
        if (picking) setPicking(false);
        draw();
        panel();
      }
    }
  });

  /* ----- 버튼 ----- */
  $("#panel").addEventListener("change", (e) => {
    if (e.target.dataset.act && e.target.tagName !== "BUTTON") act(e.target.dataset.act, e.target);
  });
  $("#panel").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]");
    if (b) act(b.dataset.act, b);
  });
  $("#panel").addEventListener(
    "toggle",
    (e) => {
      const d = e.target,
        id = d.dataset && d.dataset.k;
      if (!id) return; // 이유를 펼치면 그림에 길을 표시
      if (d.open) {
        if (hack.show === id) return;
        hack.show = id;
        document.querySelectorAll("#panel details.why").forEach((x) => {
          if (x !== d) x.open = false;
        });
        draw();
      } else if (hack.show === id) {
        hack.show = null;
        draw();
      }
    },
    true,
  );
  $("#coach").addEventListener("click", (e) => {
    const b = e.target.closest("[data-c]");
    if (b) coachAct(...b.dataset.c.split(":"));
  });
  $("#cmp").addEventListener("click", () => {
    compare();
    $("#cmpdlg").showModal();
  });
  $("#cmpbody").addEventListener("click", (e) => {
    const k = e.target.dataset.cmp;
    if (k === "close") $("#cmpdlg").close();
    if (k === "print") print();
    if (k === "keep") {
      kept = E.clone(S);
      try {
        localStorage.setItem(KEY + "-kept", JSON.stringify(kept));
      } catch {
        /* 저장 못 해도 지금 창에서는 쓸 수 있다 */
      }
      cmp.a = "kept";
      cmp.b = "now";
      compare();
    }
  });
  $("#cmpbody").addEventListener("change", (e) => {
    const k = e.target.dataset.cmp;
    if (!k) return;
    cmp[k] = k === "worst" ? e.target.checked : e.target.value;
    compare();
  });
  $("#tabs").addEventListener("click", (e) => {
    if (e.target.dataset.tab) go(e.target.dataset.tab);
  });
  $("#ex").addEventListener("change", (e) => {
    const k = e.target.value;
    e.target.value = "";
    if (k === "old") {
      const d = load(OLD);
      if (d) replace(d);
    }
    if (E.EX[k]) {
      replace(E.EX[k]());
      go("set");
      toast("예제를 불러왔어요. 이전 그림은 되돌리기로 돌아갑니다.");
    }
  });
  $("#undo").addEventListener("click", () => travel(undo, redo));
  $("#redo").addEventListener("click", () => travel(redo, undo));
  $("#svc").addEventListener("click", () => go("test"));
  $("#save").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: "application/json" }));
    a.download = "인프라_구성.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $("#open").addEventListener("click", () => $("#file").click());
  $("#file").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      const d = E.parse(await f.text());
      replace(d);
      toast("불러왔어요.");
    } catch {
      toast("이 프로그램에서 저장한 파일이 아니에요.");
    }
  });
  $("#easy").addEventListener("change", (e) => {
    easy = e.target.checked;
    draw();
  });
  // 양옆 칸 접기: 작은 화면에서 구성도를 크게 본다
  function fold(c, on = !document.body.classList.contains(c)) {
    if (document.body.classList.contains(c) === on) return;
    document.body.classList.toggle(c, on);
    foldText();
    fit();
  }
  function foldText() {
    const has = (c) => document.body.classList.contains(c);
    $("#fpal").textContent = has("nopal") ? "장비 목록 펴기" : "장비 목록 접기";
    $("#fside").textContent = has("noside") ? "설명 펴기" : "설명 접기";
    $("#fpal").setAttribute("aria-expanded", !has("nopal"));
    $("#fside").setAttribute("aria-expanded", !has("noside"));
  }
  $("#fpal").addEventListener("click", () => fold("nopal"));
  $("#fside").addEventListener("click", () => fold("noside"));
  $("#tour").addEventListener("click", () => tour === null && showTour(0));
  addEventListener("resize", fit);
  if (innerWidth <= 1000) document.body.classList.add("nopal");
  foldText();
  if (load(OLD)) $("#ex").insertAdjacentHTML("beforeend", `<option value="old">예전에 그리던 그림</option>`);
  if (fresh) showTour(0);
  else {
    draw();
    panel();
    fit();
  }
  fresh = false;
})();
