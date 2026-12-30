/* ===== 계산부: 통신 가능 여부, 해킹 확산, 개선안 비교 ===== */
const Engine = (() => {
  const PORTS = {
    443: "웹(HTTPS)",
    80: "웹(HTTP, 암호화 없음)",
    8080: "WAS",
    22: "SSH 관리",
    3389: "RDP 관리",
    445: "파일 공유",
    3306: "DB",
  };
  const WEB = [443, 80, 8080],
    ADMIN = [22, 3389, 445],
    DB = 3306;
  const { KINDS, GW } = typeof module !== "undefined" ? require("./catalog.js") : Catalog;
  const W = (o) => ({ pw: false, admin: false, app: false, authz: false, mail: false, ...o });
  const DEF = { gate: false, otp: false, edr: false, enc: false, bak: false, hfw: false };
  const is = (n, t) => n.kind === t || KINDS[n.kind].as === t;
  const has = (s, k) => s.nodes.some((n) => n.kind === k);
  const dead = (o) => !!o.off && !o.ha; // 꺼졌고 이어받을 예비 장비도 없음
  const clone = (s) => JSON.parse(JSON.stringify(s));
  const find = (s, id) =>
    s.nodes.find((n) => n.id === id) || s.zones.find((z) => z.id === id) || s.gws.find((g) => g.id === id);
  const isNet = (s, id) => (s.zones.find((z) => z.id === id) || {}).role === "internet";
  // 받침에 맞는 조사 붙이기 (예: WEB이, DB가)
  function josa(word, a, b) {
    const w =
        String(word)
          .replace(/\(.*?\)|[\s\d]+$/g, "")
          .trim() || String(word),
      c = w.charCodeAt(w.length - 1);
    const has = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 > 0 : /(WEB|[LMNR])$/i.test(w);
    return word + (has ? a : b);
  }
  const ROLES = ["internet", "cloud", "dmz", "internal", "db", "mgmt", "backup", "office", "dev", "partner"];
  /* VLAN: 구역 전체에 주거나 장비마다 따로 준다. 장비에 준 번호가 먼저다 */
  const VLANS = [10, 20, 30, 40, 50, 60];
  const vlanOf = (s, n) => n.vlan || (s.zones.find((z) => z.id === n.zone) || {}).vlan || 0;
  // 요청을 넘기거나 통신 선으로 이어 둔 상대인지
  const uses = (a, b, port) =>
    [a.up, ...(a.calls || [])].some((c) => c && c.id === b.id && (port === undefined || Number(c.port) === port));
  let seq = 0;
  const uid = (p) => p + Date.now().toString(36) + (seq++).toString(36);

  const hit = (ref, node) =>
    ref === "any" || ref === node.id || ref === node.zone || (!!node.vlan && ref === `${node.zone}@${node.vlan}`);
  const matchRule = (g, a, b, port, fakeSrc) =>
    g.rules.findIndex(
      (r) => (fakeSrc || hit(r.src, a)) && hit(r.dst, b) && (r.port === "any" || Number(r.port) === port),
    );

  // 인터넷과 (다른 장비를 거쳐서라도) 맞닿은 장비인지
  function facesNet(s, g) {
    const seen = new Set([g.id]),
      q = [g];
    while (q.length)
      for (const id of q.shift().links) {
        if (isNet(s, id)) return true;
        const o = s.gws.find((x) => x.id === id);
        if (o && !seen.has(id)) {
          seen.add(id);
          q.push(o);
        }
      }
    return false;
  }
  // 선을 따라가는 모든 경로(짧은 순). 장비와 장비를 직접 이은 선도 따라간다
  function paths(s, from, to, all = false) {
    // all: 꺼진 장비도 켜진 것으로 보고 찾기
    const up = (g) => all || !dead(g),
      out = [],
      zones = new Set(s.zones.map((z) => z.id)),
      byId = new Map(s.gws.map((g) => [g.id, g]));
    let steps = 0;
    const leave = (z, seen, used, hops) =>
      s.gws.forEach((g) => {
        if (up(g) && !used.includes(g.id) && g.links.includes(z)) enter(g, z, seen, [...used, g.id], hops);
      });
    const enter = (g, prev, seen, used, hops) => {
      if (hops.length >= 14 || out.length >= 300 || ++steps > 20000) return;
      g.links.forEach((n) => {
        if (n === prev) return;
        const next = [...hops, { g, from: prev, to: n }];
        if (zones.has(n)) {
          if (n === to) out.push(next);
          else if (!seen.includes(n)) leave(n, [...seen, n], used, next);
        } else if (byId.has(n) && up(byId.get(n)) && !used.includes(n))
          enter(byId.get(n), g.id, seen, [...used, n], next);
      });
    };
    leave(from, [from], [], []);
    return out.sort((x, y) => x.length - y.length);
  }

  // 같은 구역의 다른 VLAN으로 가는 길: 구역에 이어진 방화벽·라우터·L3까지 갔다가 되돌아온다
  function turns(s, zone, all = false) {
    const out = [];
    const go = (g, prev, hops, seen) => {
      const m = GW[g.kind];
      if ((!all && dead(g)) || m.vpn || g.kind === "bridge") return;
      if (m.mode !== "pass") return out.push([...hops, { g, from: prev, to: prev }]);
      s.gws
        .filter((x) => g.links.includes(x.id) && !seen.includes(x.id))
        .forEach((x) => go(x, g.id, [...hops, { g, from: prev, to: x.id }], [...seen, x.id]));
    };
    s.gws.filter((g) => g.links.includes(zone)).forEach((g) => go(g, zone, [], [g.id]));
    return out.sort((x, y) => x.length - y.length);
  }

  // 경로 하나를 끝까지 지나갈 수 있는지. 구역에서 다음 구역까지를 한 구간으로 본다
  function walkPath(s, p, a, b, port) {
    const zone = (id) => s.zones.some((z) => z.id === id),
      hops = [],
      prot = new Set();
    let ok = true,
      i = 0;
    while (i < p.length && ok) {
      let j = i;
      while (j < p.length - 1 && !zone(p[j].to)) j++;
      const seg = p.slice(i, j + 1),
        net = isNet(s, seg[0].from),
        vi = net ? seg.findIndex((h) => GW[h.g.kind].vpn) : -1;
      const natted = (h) => h.g.nat.some((n) => n.node === b.id && Number(n.port) === port);
      const noNat =
        net && vi < 0 && !seg.some((h) => GW[h.g.kind].nat && natted(h))
          ? seg.find((h) => GW[h.g.kind].mode === "rule") || seg.find((h) => GW[h.g.kind].nat) || seg[0]
          : null;
      for (let k = 0; k < seg.length; k++) {
        const h = seg[k],
          r =
            k < vi
              ? { ok: true, why: "VPN 암호화 통로 안이라 내용을 못 보고 통과" }
              : h === noNat
                ? { ok: false, why: `NAT 설정이 없어 인터넷에서 ${b.name}의 사설 IP를 찾아갈 수 없음`, code: "nat" }
                : passGateway(h.g, net, a, b, port);
        hops.push({ g: h.g.id, name: h.g.name, from: h.from, to: h.to, ...r });
        if (!r.ok) {
          ok = false;
          break;
        }
        if (k >= vi) {
          GW[h.g.kind].prot.forEach((x) => prot.add(x));
          if (h.g.waf) prot.add("waf");
          if (h.g.tls) prot.add("tls");
        }
      }
      i = j + 1;
    }
    return {
      ok,
      hops,
      gws: hops.map((h) => h.g),
      why: hops[hops.length - 1].why,
      code: ok ? "" : hops[hops.length - 1].code,
      prot,
      plain: port === 80 && p.some((h) => !GW[h.g.kind].vpn && (isNet(s, h.from) || isNet(s, h.to))),
    };
  }
  function passGateway(g, net, a, b, port) {
    const m = GW[g.kind];
    if (g.kind === "bridge" && port !== 445)
      return { ok: false, why: "망연계는 파일 전달(445)만 통과시킴", code: "bridge" };
    if (m.mode === "pass") return { ok: true, why: `${josa(m.name, "은", "는")} 접속 자체는 막지 않고 통과` };
    if (m.mode === "acl" && !g.rules.length) return { ok: true, why: "규칙(ACL)이 없어 그대로 통과" };
    const stolen = m.vpn && net && a.kind === "attacker" && !g.mfa,
      i = matchRule(g, a, b, port, stolen);
    if (i < 0) return { ok: false, why: "맞는 규칙이 없어 기본 차단", code: "rule" };
    if (g.rules[i].act !== "allow") return { ok: false, why: `규칙 ${i + 1}번에서 차단`, rule: i, code: "deny" };
    return {
      ok: true,
      rule: i,
      why: stolen ? `훔친 VPN 계정으로 통과 (다중인증 꺼짐, 규칙 ${i + 1}번)` : `규칙 ${i + 1}번에서 허용`,
    };
  }

  const GATES = ["pam", "dbac"];
  function reach(s, aId, bId, port) {
    const a = find(s, aId),
      b = find(s, bId);
    port = Number(port);
    const fail = (why, code) => ({ ok: false, why, code, hops: [], gws: [], prot: new Set() });
    if (!a || !b) return fail("대상을 찾을 수 없음");
    if (!a.zone || !b.zone) return fail("구역 밖에 있는 장비는 통신할 수 없음", "zone");
    const down = [a, b].find(dead);
    if (down) return fail(`${josa(down.name, "이", "가")} 꺼져 있음`, "off");
    if (!b.ports.includes(port)) return fail(`${josa(b.name, "이", "가")} ${port}번 포트를 열어두지 않음`, "port");
    if (a.kind === "attacker" && !isNet(s, a.zone) && s.nodes.some((n) => n.kind === "nac" && n.zone === a.zone))
      return fail("NAC가 등록되지 않은 기기의 접속을 막음", "nac");
    if (b.def.gate && ADMIN.includes(port) && has(s, "pam") && a.kind !== "pam")
      return fail("서버 접근제어를 거치지 않은 관리 접속이라 거부", "pam");
    if (b.def.gate && port === DB && has(s, "dbac") && a.kind !== "dbac" && !(uses(a, b, DB) && !is(a, "pc")))
      return fail("DB 접근제어를 거치지 않은 접속이라 거부", "dbac");
    const va = vlanOf(s, a),
      vb = vlanOf(s, b),
      same = a.zone === b.zone && va === vb;
    if (same && is(b, "pc") && isNet(s, b.zone))
      return fail(`${josa(b.name, "은", "는")} 외부 공유기 뒤에 있어 인터넷에서 바로 접속할 수 없음`, "home");
    if (same && b.def.hfw && !uses(a, b, port) && !GATES.includes(a.kind))
      return fail(`${b.name}의 자체 방화벽이 같은 구역에서 온 접속을 막음`, "hostfw");
    if (same)
      return {
        ok: true,
        same: true,
        why: "같은 구역이라 방화벽을 거치지 않고 바로 통신",
        hops: [],
        gws: [],
        prot: new Set(),
        plain: false,
      };
    const ways = (off) => (a.zone === b.zone ? turns(s, a.zone, off) : paths(s, a.zone, b.zone, off)),
      all = ways(false);
    if (!all.length && ways(true).length) return fail("길 중간의 장비가 꺼져 있어 지나갈 수 없음", "off");
    if (!all.length && a.zone === b.zone)
      return fail("VLAN 번호가 달라 바로 통신할 수 없고, 둘을 이어 줄 L3 스위치나 방화벽이 없음", "vlan");
    if (!all.length) return fail("두 구역을 잇는 선이나 장비가 없음", "path");
    // L2처럼 그냥 통과시키는 장비는 다른 VLAN으로 길을 찾아 주지 못한다
    const cut = (p) => {
      const h = p[0],
        why = "VLAN 번호가 달라 길을 찾아 주는 장비(L3 스위치, 방화벽) 없이는 못 건너감",
        x = { g: h.g.id, name: h.g.name, from: h.from, to: h.to, ok: false, why, code: "vlan" };
      return { ok: false, hops: [x], gws: [x.g], why, code: "vlan", prot: new Set(), plain: false };
    };
    const flat = (p) => va !== vb && p.every((h) => GW[h.g.kind].mode === "pass");
    const res = all.map((p) => (flat(p) ? cut(p) : walkPath(s, p, a, b, port))),
      open = res.filter((x) => x.ok);
    // 길이 여럿이면 공격자는 보호가 가장 적은 길을 고른다
    if (open.length) return open.reduce((m, x) => (level(x, port) < level(m, port) ? x : m));
    return res.reduce((m, x) => (x.hops.length > m.hops.length ? x : m));
  }
  // 이 길에서 웹 취약점 공격이 막히는지. IPS는 암호화된 443을 못 본다
  const guarded = (r, port) => r.prot.has("waf") || (r.prot.has("ips") && (port !== 443 || r.prot.has("tls")));
  const level = (r, port) => (guarded(r, port) ? 100 : 0) + (r.prot.has("air") ? 50 : 0) + r.prot.size;

  // 요청이 앞단 서버를 거쳐 뒤로 전달되는 길
  function chain(s, node) {
    const out = [],
      seen = new Set([node.id]);
    let cur = node;
    while (cur && cur.up && !seen.has(cur.up.id)) {
      const next = find(s, cur.up.id);
      if (!next) break;
      const r = reach(s, cur.id, next.id, cur.up.port);
      out.push({ from: cur, to: next, port: Number(cur.up.port), r });
      if (!r.ok) break;
      seen.add(next.id);
      cur = next;
    }
    return out;
  }
  // 앞단 서버가 요청을 넘기는 모든 갈래. 통신 선으로 이은 웹 서버도 한 갈래로 본다
  function chains(s, node) {
    const more = (KINDS[node.kind].fwd ? node.calls || [] : [])
      .map((c) => ({ c, to: find(s, c.id) }))
      .filter((x) => x.to && KINDS[x.to.kind].fwd && WEB.includes(Number(x.c.port)));
    return [
      chain(s, node),
      ...more.map(({ c, to }) => {
        const r = reach(s, node.id, to.id, c.port);
        return [{ from: node, to, port: Number(c.port), r }, ...(r.ok ? chain(s, to) : [])];
      }),
    ];
  }
  const dbBehind = (s, node) => {
    if (node.kind === "db") return node;
    const last = chain(s, node)
      .filter((c) => c.r.ok)
      .map((c) => c.to)
      .find((n) => n.kind === "db");
    return last || null;
  };

  function attack(s, starts) {
    const owned = new Map(),
      touch = new Map(),
      leaks = new Map(),
      steps = [];
    const siem = has(s, "siem"),
      watch = new Set(
        s.nodes
          .filter((n) => ["ids", "ndr", "honey"].includes(n.kind))
          .map((n) => n.zone)
          .filter(Boolean),
      );
    const seen = (r, b) =>
      (siem && (b.log || r.gws.some((id) => (find(s, id) || {}).log))) ||
      watch.has(b.zone) ||
      (b.def.edr && has(s, "edr"));
    const sealed = (d) => d.def.enc && has(s, "kms"); // 암호화하고 열쇠를 따로 둔 DB
    const own = (b, a, why, r, fix) => {
      if (owned.has(b.id)) return;
      owned.set(b.id, { from: a.id, why, gws: r.gws, hops: r.hops, fix });
      steps.push({ type: "own", from: a.id, to: b.id, text: `${a.name} → ${b.name} 장악`, why, det: seen(r, b), fix });
      if ((b.kind === "db" && !sealed(b)) || is(b, "file"))
        leak(b, a, `${josa(b.name, "이", "가")} 장악되어 보관 중인 정보가 나감`, r, fix);
    };
    const leak = (t, a, why, r, fix) => {
      if (leaks.has(t.id)) return;
      leaks.set(t.id, { from: a.id, why, hops: r.hops });
      steps.push({ type: "leak", from: a.id, to: t.id, text: `${t.name}의 정보 유출`, why, det: seen(r, t), fix });
    };
    const mark = (b, a, port, r, via) => {
      if (b.id !== a.id && !touch.has(b.id)) touch.set(b.id, { from: a.id, port, gws: r.gws, via });
    };

    starts.forEach((id) => {
      const n = find(s, id);
      if (n) owned.set(id, { from: null, why: "시작점", gws: [] });
      if (n && ((n.kind === "db" && !sealed(n)) || is(n, "file")))
        leak(n, n, `${josa(n.name, "이", "가")} 이미 해킹되어 보관 중인 정보가 나감`, { gws: [], hops: [] });
    });
    const queue = [...owned.keys()],
      done = new Set();
    while (queue.length) {
      const a = find(s, queue.shift());
      if (done.has(a.id)) continue;
      done.add(a.id);
      for (const b of s.nodes) {
        if (b.id === a.id) continue;
        if (
          a.kind === "attacker" &&
          b.weak.mail &&
          is(b, "pc") &&
          !dead(b) &&
          !has(s, "mailsec") &&
          !has(s, "sandbox") &&
          !(b.def.edr && has(s, "edr"))
        )
          own(b, a, "메일에 붙은 악성코드를 실행", { gws: [], hops: [] }, { id: b.id, w: "mail" });
        for (const port of b.ports) {
          const r = reach(s, a.id, b.id, port);
          if (!r.ok) continue;
          mark(b, a, port, r);
          if (ADMIN.includes(port) && b.weak.pw && !r.prot.has("air") && !(b.def.otp && has(s, "otp")))
            own(b, a, `${port}번 관리 포트에 약하거나 같은 비밀번호로 로그인`, r, { id: b.id, w: "pw" });
          if (port === DB && b.kind === "db") {
            if (b.weak.pw && !sealed(b)) leak(b, a, "DB 비밀번호가 약해서 바로 로그인", r, { id: b.id, w: "pw" });
            else if (uses(a, b) && !is(a, "pc")) leak(b, a, `${a.name}에 저장된 DB 접속 정보를 훔쳐서 조회`, r);
          }
          if (WEB.includes(port)) {
            if (b.weak.admin) own(b, a, "열려 있는 관리자 페이지로 침입", r, { id: b.id, w: "admin" });
            if (b.weak.app && !guarded(r, port)) own(b, a, "패치 안 된 웹 취약점을 공격", r, { id: b.id, w: "app" });
            if (b.weak.authz && dbBehind(s, b))
              leak(dbBehind(s, b), a, `${josa(b.name, "이", "가")} 권한을 확인하지 않아 고객번호만 바꿔 조회`, r, {
                id: b.id,
                w: "authz",
              });
            // 앞단 서버를 거쳐 뒤로 전달되는 요청
            for (const line of chains(s, b)) {
              let safe = guarded(r, port),
                onlyProxy = is(b, "proxy");
              for (const c of line) {
                if (!c.r.ok || c.to.kind === "db") break;
                safe = safe || guarded(c.r, c.port);
                mark(c.to, a, c.port, c.r, b.id);
                if (onlyProxy && c.to.weak.app && !safe)
                  own(
                    c.to,
                    a,
                    `${josa(b.name, "이", "가")} 전달한 정상 주소로 웹 취약점을 공격`,
                    { gws: [...r.gws, ...c.r.gws], hops: [...r.hops, ...c.r.hops] },
                    { id: c.to.id, w: "app" },
                  );
                if (c.to.weak.authz && dbBehind(s, c.to))
                  leak(
                    dbBehind(s, c.to),
                    a,
                    `${josa(c.to.name, "이", "가")} 권한을 확인하지 않아 고객번호만 바꿔 조회`,
                    { gws: [...r.gws, ...c.r.gws], hops: [...r.hops, ...c.r.hops] },
                    { id: c.to.id, w: "authz" },
                  );
                onlyProxy = onlyProxy && is(c.to, "proxy");
              }
            }
          }
        }
        if (owned.has(b.id) && !done.has(b.id)) queue.push(b.id);
      }
    }
    const ext = (n) => !["user", "attacker"].includes(n.kind);
    owned.forEach((_, id) => touch.delete(id));
    [...touch.keys()].forEach((id) => {
      if (!ext(find(s, id))) touch.delete(id);
    });
    return {
      owned,
      touch,
      leaks,
      steps,
      siem,
      nOwn: owned.size - starts.length,
      nTouch: touch.size,
      nLeak: leaks.size,
    };
  }

  // 최악의 경우: 모든 서버와 PC에 약점이 있다고 가정한 사본 (권한 미확인은 제외)
  function worst(s) {
    const c = clone(s);
    c.nodes.forEach((n) => {
      if (n.kind === "user" || n.kind === "attacker" || KINDS[n.kind].mg) return;
      Object.assign(n.weak, { pw: true, admin: true, app: true, mail: is(n, "pc") });
    });
    return c;
  }
  // 연결은 되는데 왜 안 뚫렸는지
  function whySafe(s, R, id) {
    const b = find(s, id),
      t = R.touch.get(id),
      why = [];
    if (!b || !t) return "";
    if (b.kind === "db")
      return R.leaks.has(id)
        ? "서버는 안 뚫렸지만 정보는 유출됨"
        : b.def.enc && has(s, "kms") && b.weak.pw
          ? "암호화되어 있고 열쇠가 따로 있어 내용을 못 봄"
          : "DB 비밀번호를 몰라 로그인 못 함";
    if (b.weak.pw && b.def.otp && has(s, "otp")) why.push("비밀번호는 약하지만 2차 인증이 막음");
    if (b.weak.app) why.push("웹 취약점 공격이 이 길에서는 막히거나 닿지 않음");
    if (b.weak.admin) why.push("관리자 페이지가 열려 있지만 이 길로는 닿지 않음");
    if (b.weak.pw && !why.length) why.push("비밀번호는 약하지만 관리 포트에 닿지 않음");
    return why.join(", ") || "켜 둔 약점이 없음";
  }

  const SHORT = {
    zone: "구역 밖에 있음",
    port: "포트가 닫혀 있음",
    off: "장비가 꺼져 있음",
    hostfw: "서버 자체 방화벽이 막음",
    nac: "NAC가 접속을 막음",
    pam: "서버 접근제어를 안 거침",
    dbac: "DB 접근제어를 안 거침",
    home: "외부 공유기 뒤에 있음",
    path: "이어진 길이 없음",
    vlan: "VLAN이 달라 막힘",
    nat: "NAT 설정이 없음",
    bridge: "망연계가 막음",
    rule: "허용 규칙이 없음",
    deny: "차단 규칙에 걸림",
  };
  // 장비마다 어디서 무엇 때문에 안 뚫렸는지. line은 한 줄, rows는 시도별 결과
  function explain(s, R) {
    const from = [...R.owned.keys()].map((id) => find(s, id)).filter(Boolean);
    return s.nodes
      .filter((b) => !["user", "attacker"].includes(b.kind) && !KINDS[b.kind].mg && !R.owned.has(b.id))
      .map((b) => {
        const t = R.touch.get(b.id),
          web = b.ports.some((p) => WEB.includes(p));
        if (t) {
          const a = find(s, t.from),
            v = t.via && find(s, t.via),
            ports = b.ports.filter((p) => from.some((x) => reach(s, x.id, b.id, p).ok)),
            rows = [];
          const r = v
              ? reach(
                  s,
                  a.id,
                  v.id,
                  v.ports.find((p) => reach(s, a.id, v.id, p).ok),
                )
              : reach(s, a.id, b.id, t.port),
            hops = v ? [...r.hops, ...reach(s, v.id, b.id, t.port).hops] : r.hops;
          const adm = ports.filter((p) => ADMIN.includes(p)),
            www = ports.filter((p) => WEB.includes(p));
          if (adm.length)
            rows.push([
              `관리 포트(${adm.join(", ")}) 로그인`,
              b.weak.pw
                ? b.def.otp && has(s, "otp")
                  ? "비밀번호는 맞혔지만 2차 인증에서 막힘"
                  : "망연계가 로그인 연결을 끊음"
                : "비밀번호가 강해서 실패",
            ]);
          if (www.length || v)
            rows.push([
              "웹 취약점 공격",
              b.weak.app
                ? www.length && !v
                  ? "길에 있는 보안 장비가 공격을 걸러 냄"
                  : "공격이 걸러지거나 앞 서버까지만 닿음"
                : "보안 패치가 되어 있어 실패",
            ]);
          if (www.length)
            rows.push(["관리자 페이지 침입", b.weak.admin ? "이 길로는 닿지 않음" : "관리자 페이지가 막혀 있어 실패"]);
          else if (v) rows.push(["관리자 페이지 침입", `${josa(v.name, "이", "가")} 정해진 주소만 넘겨줘서 닿지 않음`]);
          if (b.kind === "db")
            rows.push([
              "DB 로그인",
              R.leaks.has(b.id)
                ? "서버는 안 뚫렸지만 정보는 유출됨"
                : b.weak.pw
                  ? "들어가도 암호화되어 내용을 못 봄"
                  : "비밀번호를 몰라 실패",
            ]);
          const leak = R.leaks.has(b.id);
          return {
            id: b.id,
            name: b.name,
            code: leak ? "leak" : "weak",
            where: leak ? "정보는 유출됨" : `${b.name}까지는 닿음`,
            short: leak ? "서버 장악은 안 됨" : v ? `${v.name} 뒤에서 막힘` : whySafe(s, R, b.id),
            from: a.name,
            a: a.id,
            via: v ? v.name : "",
            hops,
            ok: true,
            rows,
          };
        }
        const tries = b.ports
          .map((p) =>
            from
              .map((a) => ({ a, p, r: reach(s, a.id, b.id, p) }))
              .reduce((m, x) => (!m || x.r.hops.length > m.r.hops.length ? x : m), null),
          )
          .filter(Boolean);
        if (!tries.length)
          return {
            id: b.id,
            name: b.name,
            code: "port",
            where: b.name,
            short: b.ports.length ? "" : "열린 포트가 없음",
            from: "",
            a: "",
            via: "",
            hops: [],
            ok: false,
            rows: [],
          };
        const m = tries.reduce((x, y) => (y.r.hops.length > x.r.hops.length ? y : x)),
          last = m.r.hops[m.r.hops.length - 1];
        return {
          id: b.id,
          name: b.name,
          code: m.r.code,
          where: last ? `${last.name}에서 막힘` : "접속이 안 됨",
          short: SHORT[m.r.code] || m.r.why,
          from: m.a.name,
          a: m.a.id,
          port: m.p,
          via: "",
          hops: m.r.hops,
          ok: false,
          web,
          rows: tries.map((x) => {
            const h = x.r.hops[x.r.hops.length - 1];
            return [`${x.p}번 (${PORTS[x.p]})`, `${h ? h.name + ": " : ""}${x.r.why}`];
          }),
        };
      });
  }

  // 디도스: 인터넷에서 WEB까지 오는 길에 방어 장비가 있는지
  function ddos(s) {
    const net = s.zones.filter((z) => z.role === "internet").map((z) => z.id);
    const u = s.nodes.find((n) => ["attacker", "user"].includes(n.kind) && net.includes(n.zone));
    if (!u) return [];
    return s.nodes
      .filter((n) => n.kind === "web")
      .map((w) => ({ w, r: reach(s, u.id, w.id, w.ports.includes(443) ? 443 : w.ports[0]) }))
      .filter((x) => x.r.ok)
      .map((x) => ({ name: x.w.name, ok: x.r.prot.has("ddos") }));
  }
  // 랜섬웨어: 장악된 서버를 백업으로 되살릴 수 있는지
  function ransom(s, R) {
    const safe = s.nodes.some((n) => n.kind === "backup" && n.zone && !R.owned.has(n.id));
    return s.nodes
      .filter((n) => R.owned.has(n.id) && n.kind !== "attacker")
      .map((n) => ({
        name: n.name,
        ok: n.def.bak && safe,
        why: !n.def.bak
          ? "백업을 받지 않음"
          : !has(s, "backup")
            ? "백업 서버가 없음"
            : safe
              ? "떨어져 있는 백업으로 복구"
              : "백업 서버도 같이 장악됨",
      }));
  }

  // 사용자가 실제로 서비스를 쓸 수 있는지
  // 꺼진 WEB을 대신할 서버: 같은 구역에 멀쩡한 WEB이 있고, 둘 다 같은 L4 스위치 뒤에 있어야 한다
  function standIn(s, u, w, port) {
    const c = clone(s);
    find(c, w.id).off = false;
    const l4 = (r) => (r.ok ? r.gws.filter((id) => find(s, id).kind === "l4") : []),
      mine = l4(reach(c, u.id, w.id, port));
    return s.nodes.find((m) => {
      if (m.id === w.id || m.kind !== "web" || m.zone !== w.zone || dead(m)) return false;
      const p = m.ports.includes(443) ? 443 : m.ports.find((x) => WEB.includes(x));
      return l4(reach(s, u.id, m.id, p)).some((id) => mine.includes(id)) && chain(s, m).every((x) => x.r.ok);
    });
  }
  // 장비를 하나씩 꺼 보고 서비스가 버티는지 확인
  function outage(s) {
    const good = service(s).filter((v) => v.ok);
    if (!good.length) return [];
    return [...s.gws, ...s.nodes.filter((n) => !["user", "attacker"].includes(n.kind) && !KINDS[n.kind].mg)]
      .filter((o) => !o.off)
      .map((o) => {
        const c = clone(s);
        find(c, o.id).off = true;
        const now = service(c),
          bad = good.filter((v) => !now.find((x) => x.id === v.id).ok),
          mate = now.find((x) => x.id === o.id && x.mate),
          bare = clone(c);
        find(bare, o.id).ha = false;
        const used = !service(bare).every((x) => x.ok) || !!mate;
        return {
          id: o.id,
          name: o.name,
          ok: !bad.length,
          used,
          why: bad.length
            ? `${bad.map((v) => v.name).join(", ")} 서비스가 멈춤`
            : mate
              ? `L4 스위치가 ${mate.mate}에 대신 보냄`
              : used
                ? "예비 장비가 이어받음"
                : "이 서비스가 지나는 곳이 아니라 영향 없음",
        };
      });
  }
  // 해킹된 장비가 자료를 인터넷으로 내보낼 수 있는지 (새로 나가는 443 접속 기준)
  function outbound(s, id, port = 443) {
    const a = find(s, id);
    if (!a || !a.zone || isNet(s, a.zone)) return null;
    const res = s.zones
      .filter((z) => z.role === "internet")
      .flatMap((z) =>
        paths(s, a.zone, z.id).map((p) => walkPath(s, p, a, { id: z.id, zone: z.id, name: z.name }, port)),
      );
    const at = (r) => r.hops.length && r.hops[r.hops.length - 1].name;
    const open = res.filter((r) => r.ok);
    if (!open.length)
      return {
        ok: false,
        code: "shut",
        why: res.length ? `${at(res[0])}에서 막힘: 나가는 허용 규칙이 없음` : "인터넷으로 나가는 길이 없음",
      };
    const free = open.find((r) => !r.prot.has("swg") && !(r.prot.has("ndlp") && r.prot.has("tls")));
    if (free)
      return {
        ok: true,
        code: "open",
        why: free.prot.has("ndlp")
          ? "443은 암호화되어 DLP가 내용을 못 봄. SSL 복호화가 필요"
          : `${port}번으로 바로 내보낼 수 있음`,
      };
    return {
      ok: false,
      code: "filter",
      why: open[0].prot.has("swg")
        ? "유해사이트 차단이 모르는 사이트 접속을 막음"
        : "네트워크 DLP가 개인정보를 찾아 막음",
    };
  }
  const exfil = (s, R) =>
    [...R.owned.keys()]
      .map((id) => find(s, id))
      .filter((n) => !["user", "attacker"].includes(n.kind))
      .map((n) => ({ id: n.id, name: n.name, r: outbound(s, n.id) }))
      .filter((x) => x.r);
  function service(s) {
    const u = s.nodes.find((n) => n.kind === "user"),
      out = [];
    if (!u) return out;
    s.nodes
      .filter((n) => n.kind === "web")
      .forEach((w) => {
        const port = w.ports.includes(443) ? 443 : w.ports.find((p) => WEB.includes(p)) || 443;
        const r = reach(s, u.id, w.id, port),
          bad = r.ok ? chain(s, w).find((c) => !c.r.ok) : null,
          mate = dead(w) && standIn(s, u, w, port);
        if (mate) {
          out.push({
            id: w.id,
            name: w.name,
            ok: true,
            mate: mate.name,
            why: `꺼졌지만 L4 스위치가 ${mate.name}에 대신 보냄`,
          });
          return;
        }
        out.push({
          id: w.id,
          name: w.name,
          ok: r.ok && !bad,
          why: !r.ok
            ? `사용자 → ${w.name}: ${r.why}`
            : bad
              ? `${bad.from.name} → ${bad.to.name}: ${bad.r.why}`
              : [u.name, w.name, ...chain(s, w).map((c) => c.to.name)].join(" → "),
        });
      });
    return out;
  }
  const serviceOk = (s) => {
    const v = service(s);
    return v.length > 0 && v.every((x) => x.ok);
  };

  const newNode = (kind, name, x, y, zone, o = {}) => ({
    id: uid("n"),
    kind,
    name,
    x,
    y,
    zone,
    ports: [...KINDS[kind].ports],
    up: null,
    calls: [], // 통신 선: 다음 서버 말고도 통신해야 하는 상대
    vlan: null,
    weak: W(),
    def: { ...DEF },
    log: false,
    off: false,
    ha: false,
    ...o,
  });
  const newGw = (kind, name, x, y, links, o = {}) => ({
    id: uid("g"),
    kind,
    name,
    x,
    y,
    links,
    rules: [],
    nat: [],
    waf: false,
    tls: false,
    mfa: kind === "ztna",
    log: false,
    off: false,
    ha: false,
    ...o,
  });
  const newZone = (name, role, x, y, w, h) => ({ id: uid("z"), name, role, x, y, w, h, vlan: null });

  /* 구역 크기: 좁으면 넓히고, 옆에 있던 것은 겹치지 않게 밀어낸다 */
  const BOX = { w: 158, h: 54 }, // 그림 속 장비 상자 크기
    ZONE = { w: 370, h: 230 }, // 새 구역 크기. 장비가 두 줄로 들어간다
    AREA = { w: 2200, h: 1300 };
  function grow(s, z, w, h) {
    const all = [...s.zones, ...s.gws, ...s.nodes],
      old = all.map((o) => [o, o.x, o.y]),
      size = [z.w, z.h];
    const stretch = (p, d, q, e, to) => {
      const was = z[p] + z[d],
        end = z[p] + to;
      if (end <= was) return;
      z[d] = to;
      const zs = s.zones.filter((o) => o !== z && o[p] >= was),
        free = [...s.gws, ...s.nodes.filter((n) => !find(s, n.zone))].filter((o) => o[p] >= was);
      const near = (a, b) => a < z[q] + z[e] + 10 && b > z[q] - 10;
      const push = Math.max(
        0,
        ...zs.filter((o) => near(o[q], o[q] + o[e])).map((o) => end + 40 - o[p]),
        ...free.filter((o) => near(o[q] - BOX[e] / 2, o[q] + BOX[e] / 2)).map((o) => end + 35 - (o[p] - BOX[d] / 2)),
      );
      const ids = zs.map((o) => o.id);
      [...zs, ...free, ...s.nodes.filter((n) => ids.includes(n.zone))].forEach((o) => (o[p] += push));
    };
    stretch("x", "w", "y", "h", w);
    stretch("y", "h", "x", "w", h);
    const fits = all.every((o) => o.x + (o.w || 80) <= AREA.w && o.y + (o.h || 30) <= AREA.h);
    if (!fits) {
      old.forEach(([o, x, y]) => Object.assign(o, { x, y }));
      [z.w, z.h] = size;
    }
    return fits;
  }
  function spot(s, z, skip) {
    // 구역 안의 빈자리
    const busy = (x, y) =>
      [...s.nodes, ...s.gws].some(
        (o) => o.id !== skip && Math.abs(o.x - x) < BOX.w + 6 && Math.abs(o.y - y) < BOX.h + 6,
      );
    for (let y = z.y + 80; y <= z.y + z.h - 30; y += 10)
      for (let x = z.x + (z.w < 330 ? z.w / 2 : 100); x <= z.x + z.w - 85; x += 10) if (!busy(x, y)) return [x, y];
    return null;
  }
  function seat(s, z, skip) {
    // 빈자리가 없으면 구역을 넓혀서라도 자리를 만든다
    for (let i = 0; i < 6; i++) {
      const p = spot(s, z, skip);
      if (p) return p;
      const wide = () => grow(s, z, Math.max(ZONE.w, z.w + 170), z.h),
        tall = () => grow(s, z, z.w, Math.max(150, z.h + 60)),
        [a, b] = z.w < 330 || z.h > z.w * 1.2 ? [wide, tall] : [tall, wide];
      if (!a() && !b()) return null;
    }
    return null;
  }
  function hold(s, z, n) {
    // 장비가 구역 밖으로 삐져나오지 않게
    n.x = Math.max(n.x, z.x + BOX.w / 2 + 10);
    n.y = Math.max(n.y, z.y + 75);
    return grow(s, z, Math.max(z.w, n.x + BOX.w / 2 + 15 - z.x), Math.max(z.h, n.y + BOX.h / 2 + 15 - z.y));
  }
  function roomy(s) {
    // 예제의 구역을 장비 두 줄 크기로. 이미 세로로 긴 인터넷 구역은 그대로 둔다
    s.zones.forEach((z) => {
      if (z.role !== "internet" || z.h < 400) grow(s, z, Math.max(z.w, ZONE.w), Math.max(z.h, ZONE.h));
    });
    return s;
  }
  const allow = (src, dst, port) => ({ act: "allow", src, dst, port });

  /* 바꿔 보기: 후보를 하나씩 적용해 결과를 비교 */
  const WEAK = {
    pw: "비밀번호를 강하게 바꾸기",
    admin: "관리자 페이지 막기",
    app: "보안 패치하기",
    authz: "권한 확인 넣기",
    mail: "첨부 실행을 막고 메일 교육하기",
  };
  function openWay(s, a, b, port) {
    // a → b 길에 필요한 규칙만 추가
    const p = paths(s, a.zone, b.zone)[0] || [];
    p.forEach(({ g }) => {
      const m = GW[g.kind].mode;
      if ((m === "rule" || (m === "acl" && g.rules.length)) && matchRule(g, a, b, port) < 0)
        g.rules.unshift(allow(a.id, b.id, port));
    });
  }
  function addProxy(s, web, was) {
    const dmz = s.zones.find((z) => z.role === "dmz" && z.id !== web.zone && z.id !== was.zone);
    if (!dmz) return false;
    const [px, py] = seat(s, dmz) || [dmz.x + 100, dmz.y + 80],
      port = web.up.port,
      p = newNode("proxy", "리버스 프록시", px, py, dmz.id, { up: { id: was.id, port } });
    s.nodes.push(p);
    s.gws.forEach((g) => {
      const i = g.rules.findIndex((r) => r.act === "allow" && r.src === web.id && r.dst === was.id);
      if (i >= 0) g.rules.splice(i, 1, allow(web.id, p.id, 443));
      if (g.nat.some((n) => n.node === was.id))
        g.nat = [...g.nat.filter((n) => n.node !== was.id), { node: p.id, port: 443 }];
    });
    openWay(s, web, p, 443);
    openWay(s, p, was, port);
    web.up = { id: p.id, port: 443 };
    return true;
  }
  function helper(s, kind, host) {
    // 관리용 장비가 없으면 하나 추가
    if (has(s, kind)) return;
    const z = find(s, host.zone);
    if (!z) return;
    const [x, y] = seat(s, z) || [z.x + 100, z.y + 80];
    s.nodes.push(newNode(kind, KINDS[kind].name, x, y, z.id));
  }
  function splitDb(s, db) {
    if (!s.nodes.some((n) => n.zone === db.zone && n.id !== db.id && !KINDS[n.kind].mg)) return false;
    const home = s.zones.find((z) => z.id === db.zone);
    // 맨 오른쪽에 놓고, 자리가 모자라면 맨 아래에 놓는다
    const right = Math.max(...s.zones.map((z) => z.x + z.w), ...s.gws.map((o) => o.x + BOX.w / 2)),
      low = Math.max(...s.zones.map((z) => z.y + z.h), ...s.gws.map((o) => o.y + BOX.h / 2)),
      side = right + 230 + ZONE.w <= AREA.w,
      [x, y] = side ? [right + 230, home.y] : [home.x, Math.min(low + 125, AREA.h - ZONE.h)];
    const z = newZone("DB 존", "db", x, y, ZONE.w, ZONE.h);
    const g = newGw("fw", "DB 방화벽", side ? x - 115 : x + 100, side ? y + 115 : y - 62, [home.id, z.id]);
    s.nodes.filter((n) => uses(n, db, DB)).forEach((n) => g.rules.push(allow(n.id, db.id, DB)));
    s.zones.push(z);
    s.gws.push(g);
    Object.assign(db, { vlan: null, zone: z.id, x: z.x + 100, y: z.y + 115 });
    return true;
  }
  function whatIf(s0, starts, bad = false) {
    // bad: 최악의 경우로 비교. 적용할 상태에는 가정한 약점을 넣지 않는다
    const s = bad ? worst(s0) : s0;
    const base = attack(s, starts),
      okBefore = serviceOk(s),
      list = [];
    const tryIt = (label, kind, fn) => {
      const c = clone(s0);
      if (fn(c) === false) return;
      const r = attack(bad ? worst(c) : c, starts);
      list.push({
        label,
        kind,
        state: c,
        own: r.nOwn,
        leak: r.nLeak,
        touch: r.nTouch,
        svc: serviceOk(c) || !okBefore,
        gain: (base.nLeak - r.nLeak) * 100 + (base.nOwn - r.nOwn) * 10 + (base.nTouch - r.nTouch),
      });
    };
    const net = s.gws.filter(
      (g) => GW[g.kind].mode === "rule" && !GW[g.kind].vpn && g.kind !== "bridge" && !g.waf && facesNet(s, g),
    );
    net.forEach((g) =>
      tryIt(`${g.name}에 웹방화벽(WAF) 붙이기`, "장비 추가", (c) => {
        find(c, g.id).waf = true;
      }),
    );
    s.nodes
      .filter((n) => n.kind === "web" && n.up && (find(s, n.up.id) || {}).kind === "was")
      .forEach((w) =>
        tryIt(`${josa(w.name, "과", "와")} WAS 사이에 리버스 프록시 넣기`, "장비 추가", (c) =>
          addProxy(c, find(c, w.id), find(c, w.up.id)),
        ),
      );
    s.nodes
      .filter((n) => n.kind === "db")
      .forEach((d) =>
        tryIt(`${josa(d.name, "을", "를")} 별도 구역으로 옮기고 방화벽 두기`, "구역 분리", (c) =>
          splitDb(c, find(c, d.id)),
        ),
      );
    s.gws
      .filter((g) => GW[g.kind].prot.includes("ips") && !g.tls)
      .forEach((g) =>
        tryIt(`${g.name}에서 암호화 풀어서 검사하기`, "설정 변경", (c) => {
          find(c, g.id).tls = true;
        }),
      );
    s.gws
      .filter((g) => GW[g.kind].vpn && !g.mfa)
      .forEach((g) =>
        tryIt(`${g.name}에 다중인증 켜기`, "설정 변경", (c) => {
          find(c, g.id).mfa = true;
        }),
      );
    const fixes = new Map();
    base.steps.forEach((t) => t.fix && fixes.set(t.fix.id + t.fix.w, t.fix));
    if (!bad)
      fixes.forEach((f) =>
        tryIt(`${find(s, f.id).name}: ${WEAK[f.w]}`, "설정 변경", (c) => {
          find(c, f.id).weak[f.w] = false;
        }),
      );
    base.owned.forEach((v, id) => {
      const n = find(s, id),
        a = v.from && find(s, v.from);
      if (a && a.zone === n.zone && vlanOf(s, a) === vlanOf(s, n) && !n.def.hfw && !is(n, "pc"))
        tryIt(`${n.name}의 자체 방화벽 켜기`, "설정 변경", (c) => {
          find(c, id).def.hfw = true;
        });
    });
    const via = (k) => (has(s, k) ? "설정 변경" : "장비 추가");
    fixes.forEach((f) => {
      const n = find(s, f.id),
        on = (k, d) => (c) => {
          const m = find(c, f.id);
          m.def[d] = true;
          helper(c, k, m);
        };
      if (f.w === "mail") {
        tryIt("메일 보안 장비 두기", "장비 추가", (c) => helper(c, "mailsec", find(c, f.id)));
        tryIt(`${n.name}에 EDR 설치하기`, via("edr"), on("edr", "edr"));
      }
      if (f.w === "pw" && n.kind !== "db") {
        tryIt(`${n.name} 관리 접속에 2차 인증 켜기`, via("otp"), on("otp", "otp"));
        tryIt(`${josa(n.name, "은", "는")} 서버 접근제어로만 관리 접속하기`, via("pam"), on("pam", "gate"));
      }
      if (f.w === "pw" && n.kind === "db") {
        tryIt(`${josa(n.name, "은", "는")} DB 접근제어로만 접속하기`, via("dbac"), on("dbac", "gate"));
        tryIt(`${n.name} 암호화하고 열쇠는 따로 두기`, via("kms"), on("kms", "enc"));
      }
    });
    s.gws.forEach((g) =>
      g.rules.forEach(
        (r, i) =>
          r.act === "allow" &&
          tryIt(`${g.name}의 규칙 ${i + 1}번 삭제`, "규칙 정리", (c) => {
            find(c, g.id).rules.splice(i, 1);
          }),
      ),
    );
    return {
      base,
      list: list
        .filter((x) => x.gain > 0 && x.svc)
        .sort((a, b) => b.gain - a.gain)
        .slice(0, 10),
    };
  }

  /* 가짜 IP (문서용·사설 대역만 사용) */
  // VLAN을 따로 준 장비는 구역 대역을 8등분한 작은 대역을 쓴다
  function ip(s, id) {
    const [zid, v] = String(id).split("@");
    if (v) return `10.10.${s.zones.findIndex((x) => x.id === zid) + 1}.${VLANS.indexOf(Number(v)) * 32 + 32}/27`;
    const g = s.gws.findIndex((x) => x.id === id);
    if (g >= 0) return `198.51.100.${((g * 10) % 250) + 1}`;
    const zi = s.zones.findIndex((x) => x.id === id);
    if (zi >= 0) return s.zones[zi].role === "internet" ? "0.0.0.0/0" : `10.10.${zi + 1}.0/24`;
    const n = find(s, id);
    if (!n || !n.zone) return "-";
    const lan = n.vlan ? VLANS.indexOf(n.vlan) * 32 + 32 : 0,
      k = lan + s.nodes.filter((x) => x.zone === n.zone && x.vlan === n.vlan).findIndex((x) => x.id === id) + 10;
    return isNet(s, n.zone) ? `203.0.113.${k}` : `10.10.${s.zones.findIndex((z) => z.id === n.zone) + 1}.${k}`;
  }
  // 같은 포트를 쓰는 서버가 여럿이면 공인 IP를 하나씩 더 씀
  const natIp = (s, g, i) =>
    `198.51.100.${((s.gws.indexOf(g) * 10) % 250) + 1 + g.nat.slice(0, i).filter((n) => Number(n.port) === Number(g.nat[i].port)).length}`;
  function iptables(s, g) {
    const out = [
      "# 기본은 모두 차단, 허용된 통신의 응답은 통과",
      "iptables -P FORWARD DROP",
      "iptables -A FORWARD -m state --state ESTABLISHED,RELATED -j ACCEPT",
    ];
    const pub = (id) => {
      // 인터넷 너머에서 오는 서버는 상대 방화벽의 공인 IP로 보임
      const n = s.nodes.find((x) => x.id === id);
      if (!n || !n.zone || g.links.includes(n.zone) || GW[g.kind].vpn || !facesNet(s, g)) return ip(s, id);
      const o = s.gws.find((x) => x.id !== g.id && !GW[x.kind].vpn && x.links.includes(n.zone) && facesNet(s, x));
      return o ? ip(s, o.id) : ip(s, id);
    };
    g.nat.forEach((n, i) =>
      out.push(
        `iptables -t nat -A PREROUTING -d ${natIp(s, g, i)} -p tcp --dport ${n.port} -j DNAT --to-destination ${ip(s, n.node)}:${n.port}`,
      ),
    );
    g.rules.forEach((r) =>
      out.push(
        [
          "iptables -A FORWARD",
          r.src !== "any" && `-s ${pub(r.src)}`,
          r.dst !== "any" && `-d ${ip(s, r.dst)}`,
          r.port !== "any" && `-p tcp --dport ${r.port}`,
          `-j ${r.act === "allow" ? "ACCEPT" : "DROP"}`,
        ]
          .filter(Boolean)
          .join(" "),
      ),
    );
    return out.join("\n");
  }

  // 삭제된 대상을 가리키는 규칙 정리, 불러온 파일 검사
  function tidy(s) {
    const ok = (id) => id === "any" || !!find(s, String(id).split("@")[0]);
    s.zones.forEach((z) => (z.vlan = (z.role !== "internet" && z.vlan) || null));
    s.nodes.forEach((n) => {
      if (n.zone && !s.zones.some((z) => z.id === n.zone)) n.zone = null;
      if (n.up && !s.nodes.some((m) => m.id === n.up.id)) n.up = null;
      n.calls = (n.calls || []).filter((c) => c.id !== n.id && s.nodes.some((m) => m.id === c.id));
      const z = s.zones.find((x) => x.id === n.zone);
      if (!n.vlan || !z || z.role === "internet" || z.vlan === n.vlan) n.vlan = null; // 구역과 같으면 따로 적지 않는다
    });
    s.gws.forEach((g) => {
      g.links = [...new Set(g.links)].filter(
        (z) => z !== g.id && (s.zones.some((x) => x.id === z) || s.gws.some((x) => x.id === z)),
      );
      g.rules = g.rules.filter((r) => ok(r.src) && ok(r.dst));
      g.nat = g.nat.filter((n) => s.nodes.some((x) => x.id === n.node));
    });
    s.gws.forEach((g) =>
      g.links.forEach((id) => {
        const o = s.gws.find((x) => x.id === id);
        if (o && !o.links.includes(g.id)) o.links.push(g.id);
      }),
    );
    return s;
  }
  // 선 잇기와 끊기. t는 구역 또는 다른 장비
  function link(s, gId, tId) {
    const g = s.gws.find((x) => x.id === gId),
      t = s.gws.find((x) => x.id === tId);
    if (!g.links.includes(tId)) g.links.push(tId);
    if (t && !t.links.includes(gId)) t.links.push(gId);
  }
  function unlink(s, gId, tId) {
    s.gws.forEach((g) => {
      if (g.id === gId) g.links = g.links.filter((x) => x !== tId);
      if (g.id === tId) g.links = g.links.filter((x) => x !== gId);
    });
  }
  function insert(s, gId, tId, nId) {
    unlink(s, gId, tId);
    link(s, nId, gId);
    link(s, nId, tId);
  }
  function parse(text) {
    const d = JSON.parse(text),
      num = (v) => Math.max(0, Math.min(2200, Number(v) || 0)),
      str = (v) => String(v ?? "").slice(0, 40),
      id = (v) =>
        String(v)
          .replace(/[^\w-]/g, "")
          .slice(0, 40),
      vlan = (v) => (VLANS.includes(Number(v)) ? Number(v) : null),
      // 규칙에서는 "구역@VLAN"도 쓴다
      ref = (v) => {
        const [z, n] = String(v).split("@");
        return id(z) + (vlan(n) ? "@" + vlan(n) : "");
      };
    if (!d || !Array.isArray(d.zones) || !Array.isArray(d.nodes) || !Array.isArray(d.gws))
      throw new Error("구성도 파일이 아닙니다");
    const port = (p) => (p === "any" ? "any" : PORTS[p] ? Number(p) : 443);
    return tidy({
      ...(d.title ? { title: str(d.title) } : {}),
      zones: d.zones.map((z) => ({
        id: id(z.id),
        name: str(z.name),
        role: ROLES.includes(z.role) ? z.role : "internal",
        x: num(z.x),
        y: num(z.y),
        w: Math.max(150, num(z.w)),
        h: Math.max(100, num(z.h)),
        vlan: vlan(z.vlan),
      })),
      nodes: d.nodes
        .filter((n) => Object.hasOwn(KINDS, n.kind))
        .map((n) => ({
          id: id(n.id),
          kind: n.kind,
          name: str(n.name),
          x: num(n.x),
          y: num(n.y),
          zone: n.zone ? id(n.zone) : null,
          ports: (n.ports || []).map(Number).filter((p) => PORTS[p]),
          up: n.up ? { id: id(n.up.id), port: port(n.up.port) } : null,
          calls: (n.calls || []).map((c) => ({ id: id(c.id), port: port(c.port) })),
          vlan: vlan(n.vlan),
          weak: Object.fromEntries(Object.keys(WEAK).map((k) => [k, !!(n.weak || {})[k]])),
          def: Object.fromEntries(Object.keys(DEF).map((k) => [k, !!(n.def || {})[k]])),
          log: !!n.log,
          off: !!n.off,
          ha: !!n.ha,
        })),
      gws: d.gws
        .filter((g) => Object.hasOwn(GW, g.kind))
        .map((g) => ({
          id: id(g.id),
          kind: g.kind,
          name: str(g.name),
          x: num(g.x),
          y: num(g.y),
          links: (g.links || []).map(id),
          rules: (g.rules || []).map((r) => ({
            act: r.act === "deny" ? "deny" : "allow",
            src: ref(r.src),
            dst: ref(r.dst),
            port: port(r.port),
          })),
          nat: (g.nat || []).map((n) => ({ node: id(n.node), port: port(n.port) })),
          waf: !!g.waf,
          tls: !!g.tls,
          mfa: !!g.mfa,
          log: !!g.log,
          off: !!g.off,
          ha: !!g.ha,
        })),
    });
  }

  return {
    PORTS,
    ROLES,
    VLANS,
    vlanOf,
    uses,
    ADMIN,
    KINDS,
    GW,
    is,
    has,
    facesNet,
    link,
    unlink,
    insert,
    ddos,
    dead,
    outage,
    outbound,
    exfil,
    ransom,
    guarded,
    paths,
    worst,
    whySafe,
    explain,
    WEAK,
    W,
    DEF,
    clone,
    find,
    uid,
    reach,
    chain,
    attack,
    service,
    serviceOk,
    whatIf,
    josa,
    ip,
    natIp,
    iptables,
    tidy,
    parse,
    newNode,
    newGw,
    newZone,
    BOX,
    ZONE,
    AREA,
    grow,
    seat,
    hold,
    roomy,
    splitDb,
    addProxy,
    allow,
    isNet,
  };
})();
if (typeof module !== "undefined") module.exports = Engine;
