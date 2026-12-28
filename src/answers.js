/* ===== 연습문제와 고장 찾기의 채점, 틀린 이유, 정답 ===== */
const Answers = (() => {
  const E = typeof module !== "undefined" ? require("./scenarios.js") : Engine;
  const { allow, find, josa, reach, attack, chain } = E;
  const TRIES = 3; // 이만큼 틀리면 정답 보기가 열린다
  const by = (s, k) => s.nodes.find((n) => n.kind === k);
  const named = (s, n) => [...s.nodes, ...s.gws, ...s.zones].find((x) => x.name === n);
  const KO = { user: "사용자", attacker: "공격자", web: "WEB", was: "WAS", db: "DB", file: "파일 서버", pc: "PC" };

  /* ----- 틀린 이유: { why: 설명, at: 그림에 표시할 장비 } ----- */
  const say = (why, ...at) => ({ why, at: at.filter(Boolean).map((o) => o.id || o) });
  const gone = (s, ...kinds) => {
    const k = kinds.find((x) => !by(s, x));
    return k && say(`${josa(KO[k], "이", "가")} 그림에 없어요. 지웠다면 되돌리기로 살려 주세요.`);
  };
  // 이어져야 하는데 막힌 접속
  function shut(s, a, b, port) {
    const r = reach(s, a.id, b.id, port),
      last = !r.ok && r.hops[r.hops.length - 1];
    if (r.ok) return null;
    const spot = last ? last.g : r.code === "path" ? null : r.code === "zone" && !a.zone ? a : b;
    return say(`${a.name} → ${b.name} ${port}번이 막혀요. ${last ? last.name + ": " : ""}${r.why}.`, spot);
  }
  // 막혀야 하는데 이어진 접속
  function open(s, a, b, port) {
    const r = reach(s, a.id, b.id, port);
    if (!r.ok) return null;
    return r.same
      ? say(`${a.name} → ${b.name} ${port}번이 그대로 통해요. 같은 구역이라 방화벽을 거치지 않아요.`, a, b)
      : say(
          `${a.name} → ${b.name} ${port}번이 그대로 통해요. ${r.hops.map((h) => h.name).join(", ")}에서 통과시켰어요.`,
          ...r.gws,
        );
  }
  function service(s, ...kinds) {
    const no = gone(s, "user", "web", ...kinds);
    if (no) return no;
    for (const v of E.service(s).filter((x) => !x.ok)) {
      const w = find(s, v.id),
        bad = chain(s, w).find((c) => !c.r.ok),
        front = shut(s, by(s, "user"), w, w.ports.includes(443) || !w.ports.includes(80) ? 443 : 80);
      return front || (bad && shut(s, bad.from, bad.to, bad.port)) || say(v.why, w);
    }
    const cut = ["web", "was"].map((k) => by(s, k)).find((n, i) => (i === 0 || kinds.includes("was")) && n && !n.up);
    return cut ? say(`${cut.name}에 '요청을 넘길 다음 서버'가 비어 있어요.`, cut) : null;
  }
  // 해킹이 번진 길을 처음부터 끝까지 적는다
  function spread(s, from, bad) {
    const R = attack(s, [from.id]),
      end = R.steps.find((t) => bad(t));
    if (!end) return null;
    const road = [end];
    for (let t = end; (t = R.steps.find((x) => x.type === "own" && x.to === road[0].from)) && !road.includes(t);)
      road.unshift(t);
    const text = (t, i) => `${!i && t.type === "leak" && t.from !== t.to ? from.name + " → " : ""}${t.text} (${t.why})`;
    return say(`${road.map(text).join(" → ")}.`, ...road.map((t) => t.to));
  }
  const leak = (s, k) => gone(s, k) || spread(s, by(s, k), (t) => t.type === "leak");
  const own = (s, k, ...victims) =>
    gone(s, k, ...victims) ||
    spread(s, by(s, k), (t) => victims.some((v) => t.to === by(s, v).id) && (t.type === "own" || victims.length > 1));
  const keep = (s, k, w, t) => gone(s, k) || (by(s, k).weak[w] ? null : say(t, by(s, k)));
  const port = (s, k, p) =>
    gone(s, k) ||
    (by(s, k).ports.includes(p)
      ? null
      : say(`${by(s, k).name}의 ${p}번 포트가 꺼져 있어요. 포트는 켜 두고 풀어야 해요.`, by(s, k)));
  function strict(s) {
    // 고장 찾기: 고친다고 다른 곳까지 열었는지
    const no = gone(s, "attacker", "was", "db");
    if (no) return no;
    const g = s.gws.find((x) => x.rules.some((r) => r.act === "allow" && r.src === "any" && r.dst === "any"));
    if (g) return say(`${g.name}에 출발과 도착이 모두 '전체(any)'인 허용 규칙이 있어요.`, g);
    const a = by(s, "attacker");
    return open(s, a, by(s, "was"), 8080) || open(s, a, by(s, "db"), 3306) || open(s, a, by(s, "was"), 22);
  }

  /* ----- 정답: steps는 글, solve는 처음 그림을 정답으로 바꾸는 함수 ----- */
  const split = (s) => E.splitDb(s, by(s, "db"));
  const web443 = (s) => allow(s.zones[0].id, by(s, "web").id, 443);
  const site = (s) => service(s, "was");
  // 고장 찾기 그림에는 재택용 VPN 길이 따로 있어, 고객이 다니는 길이 끊겼는지 먼저 본다
  function front(s) {
    const w = by(s, "web"),
      z = s.zones.find((x) => x.role === "internet"),
      road = !w || !w.zone || !z || E.paths(s, z.id, w.zone, true).some((p) => p.every((h) => h.g.kind !== "vpn"));
    return road ? site(s) : say("인터넷에서 WEB까지 선이 이어져 있지 않아요.", named(s, "라우터"), named(s, "방화벽"));
  }
  function remote(s) {
    const no = gone(s, "was"),
      p = named(s, "재택 PC"),
      v = named(s, "재택용 VPN");
    if (no) return no;
    if (!p) return say("재택 PC가 그림에 없어요. 지웠거나 이름을 바꿨다면 되돌려 주세요.");
    const r = reach(s, p.id, by(s, "was").id, 22);
    // 다른 길 말고 VPN 길에서 막힌 이유를 말한다
    const only = v && { ...s, gws: [v] };
    return (r.ok ? null : (only && shut(only, p, by(s, "was"), 22)) || shut(s, p, by(s, "was"), 22)) || service(s);
  }
  const fault = (steps, solve, first = front) => ({ steps, solve, miss: [first, strict] });

  const LIST = {
    m1: {
      steps: [
        "방화벽을 누르고 <b>+ NAT 추가</b>: WEB, 443",
        "같은 화면에서 <b>+ 규칙 추가</b>: 허용, 출발 인터넷, 도착 WEB, 포트 443",
        "3389는 규칙에 넣지 않습니다. 명단에 없으면 저절로 막힙니다.",
      ],
      solve(s) {
        s.gws[0].nat = [{ node: by(s, "web").id, port: 443 }];
        s.gws[0].rules = [web443(s)];
      },
      miss: [
        (s) => gone(s, "user", "web") || shut(s, by(s, "user"), by(s, "web"), 443),
        (s) => gone(s, "attacker") || port(s, "web", 3389) || open(s, by(s, "attacker"), by(s, "web"), 3389),
      ],
    },
    m2: {
      steps: [
        "방화벽에서 출발·도착이 모두 '전체(any)'인 규칙을 <b>×</b>로 지웁니다.",
        "규칙 추가: 허용, 인터넷 → WEB, 443",
        "규칙 추가: 허용, 재택 PC → WEB, 3389. 출발을 '인터넷'으로 하면 공격자도 들어옵니다.",
      ],
      solve(s) {
        s.gws[0].rules = [web443(s), allow(by(s, "pc").id, by(s, "web").id, 3389)];
      },
      miss: [
        (s) => gone(s, "user", "web") || shut(s, by(s, "user"), by(s, "web"), 443),
        (s) => gone(s, "pc", "web") || shut(s, by(s, "pc"), by(s, "web"), 3389),
        (s) => gone(s, "attacker", "web") || open(s, by(s, "attacker"), by(s, "web"), 3389),
      ],
    },
    m3: {
      steps: [
        "왼쪽 '구역'에서 <b>DB 존</b>을 추가하고 DB를 그 안으로 옮깁니다.",
        "방화벽을 하나 더 놓고 <b>DMZ</b>와 <b>DB 존</b>을 잇습니다.",
        "새 방화벽에 규칙 추가: 허용, WAS → DB, 3306. WEB은 명단에 없으니 막힙니다.",
      ],
      solve: split,
      miss: [
        site,
        (s) => gone(s, "web") || port(s, "db", 3306) || open(s, by(s, "web"), by(s, "db"), 3306),
        (s) => leak(s, "web"),
      ],
    },
    m4: {
      steps: [
        "중계 구역에 <b>리버스 프록시</b>를 놓고, 요청을 넘길 다음 서버를 <b>WAS 8080</b>으로 정합니다.",
        "WEB의 '요청을 넘길 다음 서버'를 <b>리버스 프록시 443</b>으로 바꿉니다.",
        "방화벽의 WEB → WAS 규칙을 지우고, <b>WEB → 리버스 프록시 443</b>과 <b>리버스 프록시 → WAS 8080</b>을 허용합니다.",
      ],
      solve: (s) => E.addProxy(s, by(s, "web"), by(s, "was")),
      miss: [
        (s) => service(s),
        (s) => keep(s, "was", "admin", "WAS의 관리자 페이지 약점을 껐어요. 이 문제에서는 켜 둔 채로 풀어야 해요."),
        (s) => own(s, "web", "was"),
      ],
    },
    m5: {
      steps: [
        "<b>DB 존</b>을 만들어 DB를 옮기고, 방화벽을 두어 <b>WAS → DB 3306</b>만 허용합니다.",
        "WAS의 약점 '관리자 페이지'를 끕니다. WEB이 뚫려도 WAS로 못 넘어갑니다.",
        "파일 서버의 약한 비밀번호를 고칩니다.",
        "이것은 여러 정답 중 하나입니다. 웹방화벽을 더하면 첫 침입도 막을 수 있습니다.",
      ],
      solve(s) {
        split(s);
        by(s, "was").weak.admin = false;
        by(s, "file").weak.pw = false;
      },
      miss: [
        site,
        (s) => port(s, "db", 3306) || port(s, "file", 445),
        (s) => leak(s, "attacker"),
        (s) => leak(s, "web"),
      ],
    },
    m6: {
      steps: [
        "위쪽 <b>선 잇기</b>를 누르고 인터넷 구역에서 라우터로 끕니다.",
        "라우터에서 방화벽으로 끕니다.",
        "방화벽에서 DMZ 구역으로 끕니다. 규칙과 NAT는 이미 들어 있습니다.",
      ],
      solve(s) {
        const [r, f] = s.gws;
        E.link(s, r.id, s.zones[0].id);
        E.link(s, r.id, f.id);
        E.link(s, f.id, s.zones[1].id);
      },
      miss: [
        (s) => gone(s, "user", "web") || shut(s, by(s, "user"), by(s, "web"), 443),
        (s) => {
          const no = gone(s, "user", "web") || shut(s, by(s, "user"), by(s, "web"), 443);
          if (no) return say("아직 길이 이어지지 않아 순서를 확인할 수 없어요.");
          const r = reach(s, by(s, "user").id, by(s, "web").id, 443);
          return say(`지금 지나는 장비: ${r.hops.map((h) => h.name).join(" → ")}. 라우터가 먼저여야 해요.`, ...r.gws);
        },
      ],
    },
    m7: {
      steps: [
        "인터넷과 방화벽 사이의 선을 누릅니다.",
        "왼쪽 장비에서 <b>웹방화벽</b>을 누르면 선 중간에 들어갑니다.",
        "IPS는 암호화된 443을 못 봐서 혼자서는 못 막습니다. SSL 복호화와 같이 넣으면 됩니다.",
      ],
      solve(s) {
        const f = s.gws[0],
          z = s.zones[0],
          w = E.newGw("waf", "웹방화벽", Math.round((z.x + z.w + f.x) / 2), f.y, []);
        s.gws.push(w);
        E.insert(s, f.id, z.id, w.id);
      },
      miss: [
        (s) => service(s),
        (s) => keep(s, "web", "app", "WEB의 웹 취약점을 껐어요. 이 문제에서는 켜 둔 채로 풀어야 해요."),
        (s) => own(s, "attacker", "web"),
      ],
    },
    m8: {
      steps: [
        "내부 존에 <b>2차 인증 서버</b>를 추가합니다.",
        "파일 서버를 누르고 보호 설정에서 <b>관리 접속에 2차 인증</b>을 켭니다.",
        "서버 접근제어를 쓰거나, 파일 서버를 다른 구역으로 옮겨도 정답입니다.",
      ],
      solve(s) {
        const f = by(s, "file"),
          z = find(s, f.zone),
          [x, y] = E.seat(s, z);
        s.nodes.push(E.newNode("otp", E.KINDS.otp.name, x, y, z.id));
        f.def.otp = true;
      },
      miss: [
        (s) =>
          keep(s, "file", "pw", "파일 서버의 약한 비밀번호를 고쳤어요. 이 문제에서는 그대로 두고 풀어야 해요.") ||
          port(s, "file", 445) ||
          say("파일 서버가 구역 밖에 있어요. 구역 안으로 끌어다 놓으세요.", by(s, "file")),
        (s) => {
          const p = by(s, "pc");
          if (p && !p.zone) return say("업무 PC가 구역 밖에 있어요. 구역 안으로 끌어다 놓으세요.", p);
          return own(s, "pc", "file");
        },
      ],
    },
    m9: {
      steps: [
        "방화벽 2를 누르고 '내부 존 → 인터넷, 전체' 규칙을 찾습니다.",
        "출발을 <b>직원 PC</b>로, 포트를 <b>443</b>으로 바꿉니다.",
        "방화벽 1도 똑같이 좁히면 더 안전합니다.",
      ],
      solve(s) {
        s.gws.slice(0, 2).forEach((g) => {
          g.rules[g.rules.length - 1] = allow(by(s, "pc").id, s.zones[0].id, 443);
        });
      },
      miss: [
        site,
        (s) => {
          const no = gone(s, "pc");
          if (no) return no;
          const o = E.outbound(s, by(s, "pc").id);
          return say(`직원 PC가 인터넷에 못 나가요. ${o ? o.why : "내부 존 안에 있어야 해요"}.`, by(s, "pc"));
        },
        (s) => {
          const no = gone(s, "was");
          if (no) return no;
          const w = by(s, "was"),
            p = Object.keys(E.PORTS).find((x) => (E.outbound(s, w.id, Number(x)) || {}).ok);
          return p
            ? say(`WAS가 ${p}번 포트로 인터넷에 나갈 수 있어요. 방화벽의 '인터넷으로 나가는' 규칙을 보세요.`, w)
            : say("WAS가 내부 구역 안에 있어야 해요.", w);
        },
      ],
    },
    m10: {
      steps: [
        "WAS를 누르고 보호 설정에서 <b>서버 자체 방화벽</b>을 켭니다.",
        "DB도 똑같이 켭니다. 하나만 켜면 다른 쪽으로 들어옵니다.",
      ],
      solve(s) {
        ["was", "db"].forEach((k) => (by(s, k).def.hfw = true));
      },
      miss: [
        (s) => service(s, "was", "db"),
        (s) => {
          const no = gone(s, "web", "was", "db");
          if (no) return no;
          const l = ["web", "was", "db"].map((k) => by(s, k)),
            fixed = l.slice(1).find((n) => !n.weak.pw);
          return fixed
            ? say(`${fixed.name}의 약한 비밀번호를 고쳤어요. 이 문제에서는 그대로 두고 풀어야 해요.`, fixed)
            : say("세 서버가 같은 구역에 있어야 해요.", ...l);
        },
        (s) => own(s, "web", "was", "db"),
      ],
    },
    m11: {
      steps: [
        "방화벽 1, 2, 3과 L4 스위치를 하나씩 눌러 <b>예비 장비 두기 (이중화)</b>를 켭니다.",
        "WAS와 DB도 똑같이 켭니다.",
        "WEB은 두 대라서 L4 스위치가 나머지 한 대로 보내 줍니다.",
      ],
      solve(s) {
        [...s.gws, by(s, "was"), by(s, "db")].forEach((o) => (o.ha = true));
      },
      miss: [
        (s) =>
          service(s, "was") ||
          say("요청을 받는 WEB이 두 대 있어야 해요. 지웠다면 되돌리기로 살려 주세요.", by(s, "web")),
        (s) => {
          const off = [...s.nodes, ...s.gws].filter((x) => x.off),
            bad = E.outage(s).filter((x) => !x.ok);
          if (off.length) return say(`${off.map((x) => x.name).join(", ")}: 꺼져 있어요. 다시 켜 주세요.`, ...off);
          return bad.length
            ? say(`${bad.map((x) => x.name).join(", ")}: 하나만 꺼져도 서비스가 멈춰요.`, ...bad)
            : say("서비스가 먼저 정상이어야 확인할 수 있어요.");
        },
      ],
    },
    f1: fault(["방화벽을 누릅니다.", "규칙 1번 '차단, 전체 → 전체'를 <b>×</b>로 지웁니다."], (s) => {
      named(s, "방화벽").rules.shift();
    }),
    f2: fault(["방화벽을 누릅니다.", "<b>+ NAT 추가</b>를 누르고 WEB, 443으로 정합니다."], (s) => {
      named(s, "방화벽").nat = [{ node: by(s, "web").id, port: 443 }];
    }),
    f3: fault(["WAS를 누릅니다.", "열어둘 포트에서 <b>8080</b>을 켜고, 안 쓰는 80은 끕니다."], (s) => {
      by(s, "was").ports = [8080, 22];
    }),
    f4: fault(["DB 방화벽을 누릅니다.", "허용 규칙의 출발을 WEB에서 <b>WAS</b>로 바꿉니다."], (s) => {
      named(s, "DB 방화벽").rules = [allow(by(s, "was").id, by(s, "db").id, 3306)];
    }),
    f5: fault(["위쪽 <b>선 잇기</b>를 누릅니다.", "라우터에서 방화벽으로 끌어 선을 잇습니다."], (s) =>
      E.link(s, named(s, "라우터").id, named(s, "방화벽").id),
    ),
    f6: fault(
      ["재택용 VPN을 누릅니다.", "규칙의 포트를 3389에서 <b>22</b>로 바꿉니다."],
      (s) => {
        named(s, "재택용 VPN").rules[0].port = 22;
      },
      remote,
    ),
  };

  // 채점: 조건마다 맞았는지, 틀렸으면 이유와 자리
  const grade = (m, s) =>
    m.check(s).map(([text, ok], i) => ({
      text,
      ok: !!ok,
      ...(ok ? { why: "", at: [] } : LIST[m.id].miss[i](s) || say("조건을 아직 만족하지 못했어요.")),
    }));
  // 정답 그림과, 처음 그림에서 달라진 장비
  function solve(m) {
    const s = m.make(),
      old = E.clone(s);
    LIST[m.id].solve(s);
    E.tidy(s);
    const same = (o) => {
        const p = find(old, o.id),
          bare = (x) => JSON.stringify({ ...x, x: 0, y: 0 });
        return p && bare(p) === bare(o);
      },
      diff = [...s.nodes, ...s.gws].filter((o) => !same(o)).map((o) => o.id);
    return { state: s, diff, steps: LIST[m.id].steps };
  }
  return { TRIES, LIST, grade, solve };
})();
if (typeof module !== "undefined") module.exports = Answers;
