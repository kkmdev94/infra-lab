const test = require("node:test"),
  A = require("node:assert"),
  E = require("../src/scenarios.js");
const n = (s, x) => s.nodes.find((v) => v.name === x),
  g = (s, x) => s.gws.find((v) => v.name === x);
const names = (s, m) => [...m.keys()].map((i) => E.find(s, i).name).join(",");
test("프록시 구성 서비스 정상", () => A(E.serviceOk(E.EX.proxy()), JSON.stringify(E.service(E.EX.proxy()))));
test("프록시 구성: 공격자는 WEB만 장악, 유출 0", () => {
  const s = E.EX.proxy(),
    r = E.attack(s, [n(s, "공격자").id]);
  A.equal(names(s, r.owned), "공격자,WEB");
  A.equal(r.nLeak, 0);
});
test("프록시 구성: WEB→DB 차단, 인터넷→WAS 차단", () => {
  const s = E.EX.proxy();
  A(!E.reach(s, n(s, "WEB").id, n(s, "DB").id, 3306).ok);
  A(!E.reach(s, n(s, "공격자").id, n(s, "WAS").id, 8080).ok);
});
test("전부 DMZ: 전부 장악·유출", () => {
  const s = E.EX.flat(),
    r = E.attack(s, [n(s, "공격자").id]);
  A(r.nLeak === 2);
});
test("직접연결: WAS 장악→DB 유출, 프록시 넣으면 둘 다 0", () => {
  const s = E.EX.direct();
  A(E.serviceOk(s));
  const w = E.whatIf(s, [n(s, "WEB").id]);
  A(w.base.owned.has(n(s, "WAS").id) && w.base.nLeak === 1);
  const p = w.list.find((x) => x.label.includes("프록시"));
  A(p && p.own === 0 && p.leak === 0 && E.serviceOk(p.state));
});
test("프록시는 웹 취약점·권한 미확인은 못 막음", () => {
  let s = E.EX.proxy();
  n(s, "WAS").weak.app = true;
  A(E.attack(s, [n(s, "WEB").id]).owned.has(n(s, "WAS").id));
  s = E.EX.proxy();
  n(s, "WAS").weak.authz = true;
  A.equal(E.attack(s, [n(s, "공격자").id]).nLeak, 1);
});
test("WAF는 웹 취약점 막고 권한 미확인은 못 막음", () => {
  const s = E.EX.proxy();
  g(s, "방화벽").waf = true;
  A.equal(E.attack(s, [n(s, "공격자").id]).nOwn, 0);
  n(s, "WAS").weak.authz = true;
  A.equal(E.attack(s, [n(s, "공격자").id]).nLeak, 1);
});
test("VPN 다중인증", () => {
  const s = E.EX.tier(),
    r = () => E.reach(s, n(s, "공격자").id, n(s, "WAS").id, 22).ok;
  A(!r());
  g(s, "재택용 VPN").mfa = false;
  A(r());
  A(E.reach(s, n(s, "재택 PC").id, n(s, "WAS").id, 22).ok);
});
test("규칙 순서와 NAT", () => {
  const s = E.EX.proxy(),
    f = g(s, "방화벽"),
    q = () => E.reach(s, n(s, "사용자").id, n(s, "WEB").id, 443);
  f.rules.unshift({ act: "deny", src: "any", dst: "any", port: "any" });
  A(/1번에서 차단/.test(q().why));
  f.rules.shift();
  f.nat = [];
  A(/NAT/.test(q().why));
});
test("관제는 탐지만", () => {
  const s = E.EX.proxy();
  s.nodes.push(E.newNode("siem", "관제", 0, 0, null));
  const a = n(s, "공격자").id,
    b = E.attack(s, [a]);
  A(!b.steps[0].det);
  g(s, "방화벽").log = true;
  const r = E.attack(s, [a]);
  A(r.steps[0].det);
  A.equal(r.nOwn, b.nOwn);
});
E.MISSIONS.forEach((m) =>
  test("문제 처음엔 미완료 " + m.title, () => {
    const v = m.check(m.make());
    A(v.some((x) => !x[1]));
  }),
);
test("문제1 풀이", () => {
  const m = E.MISSIONS[0],
    s = m.make(),
    w = n(s, "WEB");
  s.gws[0].nat = [{ node: w.id, port: 443 }];
  s.gws[0].rules = [E.allow(s.zones[0].id, w.id, 443)];
  A(m.check(s).every((x) => x[1]));
});
test("문제2 풀이", () => {
  const m = E.MISSIONS[1],
    s = m.make(),
    w = n(s, "WEB");
  s.gws[0].rules = [E.allow(s.zones[0].id, w.id, 443), E.allow(n(s, "재택 PC").id, w.id, 3389)];
  A(m.check(s).every((x) => x[1]));
});
test("문제3 풀이(바꿔보기)", () => {
  const m = E.MISSIONS[2],
    s = m.make(),
    w = E.whatIf(s, [n(s, "WEB").id]);
  const x = w.list.find((v) => v.kind === "구역 분리");
  A(x && m.check(x.state).every((v) => v[1]), JSON.stringify(m.check(x.state)));
});
test("문제4 풀이", () => {
  const m = E.MISSIONS[3],
    s = m.make(),
    x = E.whatIf(s, [n(s, "WEB").id]).list.find((v) => v.label.includes("프록시"));
  A(m.check(x.state).every((v) => v[1]));
});
test("문제5 바꿔보기 반복으로 풀림", () => {
  const m = E.MISSIONS[4];
  let s = m.make();
  for (let i = 0; i < 8 && !m.check(s).every((v) => v[1]); i++) {
    const x = E.whatIf(s, [n(s, "WEB").id]).list[0];
    if (!x) break;
    s = x.state;
  }
  A(m.check(s).every((v) => v[1]));
});
test("저장→불러오기 동일", () => {
  const s = E.EX.proxy();
  A.deepEqual(E.parse(JSON.stringify(s)), s);
});
test("이상한 파일 거부", () => {
  A.throws(() => E.parse("{}"));
  A.throws(() => E.parse("x"));
});
test("iptables 명령어에 NAT와 규칙이 들어감", () => {
  const s = E.EX.proxy(),
    o = E.iptables(s, g(s, "방화벽"));
  A.match(o, /-P FORWARD DROP/);
  A.match(o, /DNAT --to-destination 10\.10\.2\.10:443/);
  A.match(o, /-d 10\.10\.4\.10 -p tcp --dport 8080 -j ACCEPT/);
});

test("해킹된 파일서버에서 시작하면 유출 1", () => {
  const s = E.EX.proxy();
  A.equal(E.attack(s, [n(s, "파일 서버").id]).nLeak, 1);
});

test("종합 예제: 서비스 정상, 약점 있어도 공격자 0", () => {
  const s = E.EX.full();
  A(E.serviceOk(s), JSON.stringify(E.service(s)));
  const r = E.attack(s, [n(s, "공격자").id]);
  A.equal(r.nOwn + r.nLeak, 0, names(s, r.owned));
  A(E.ddos(s)[0].ok);
  const q = E.attack(s, [n(s, "업무 PC").id]);
  A.equal(q.nOwn + q.nLeak, 0, names(s, q.owned));
  A(E.reach(s, n(s, "DB 접근제어").id, n(s, "DB").id, 3306).ok);
  A(E.reach(s, n(s, "서버 접근제어").id, n(s, "WAS").id, 22).ok);
});
test("종합 예제에서 장비를 하나씩 빼면 뚫림", () => {
  const go = (f, st) => {
    const s = E.EX.full();
    f(s);
    E.tidy(s);
    const r = E.attack(s, [n(s, st).id]);
    return r.nOwn + r.nLeak;
  };
  const rm = (k) => (s) => {
    s.nodes = s.nodes.filter((x) => x.kind !== k);
  };
  A(
    go((s) => {
      const w = g(s, "웹방화벽"),
        r = g(s, "라우터"),
        f = g(s, "방화벽");
      s.gws = s.gws.filter((x) => x !== w);
      E.link(s, r.id, f.id);
    }, "공격자") > 0,
    "waf",
  );
  A(go(rm("edr"), "공격자") > 0, "edr");
  A(go(rm("otp"), "업무 PC") > 0, "otp");
  A(go(rm("pam"), "업무 PC") > 0, "pam");
});
test("IPS는 443을 못 보고, SSL 복호화가 있으면 막음", () => {
  const m = E.MISSIONS.find((x) => x.id === "m7"),
    s = m.make(),
    f = s.gws[0],
    z = s.zones[0].id;
  const a = E.newGw("ips", "IPS", 0, 0, []);
  s.gws.push(a);
  E.insert(s, f.id, z, a.id);
  A(E.serviceOk(s));
  A(!m.check(s)[2][1]);
  const b = E.newGw("tls", "T", 0, 0, []);
  s.gws.push(b);
  E.insert(s, a.id, f.id, b.id);
  A(m.check(s).every((v) => v[1]));
});
test("문제7 웹방화벽 끼우기", () => {
  const m = E.MISSIONS.find((x) => x.id === "m7"),
    s = m.make(),
    w = E.newGw("waf", "W", 0, 0, []);
  s.gws.push(w);
  E.insert(s, s.gws[0].id, s.zones[0].id, w.id);
  A(m.check(s).every((v) => v[1]));
});
test("보호 장비 없는 옆길이 있으면 뚫림", () => {
  const m = E.MISSIONS.find((x) => x.id === "m7"),
    s = m.make(),
    w = E.newGw("waf", "W", 0, 0, []);
  s.gws.push(w);
  E.link(s, w.id, s.gws[0].id);
  E.link(s, w.id, s.zones[0].id);
  A(!m.check(s)[2][1]);
});
test("문제6 선 잇기, 끊으면 다시 막힘", () => {
  const m = E.MISSIONS.find((x) => x.id === "m6"),
    s = m.make(),
    r = g(s, "라우터"),
    f = g(s, "방화벽");
  E.link(s, r.id, s.zones[0].id);
  E.link(s, r.id, f.id);
  A(!m.check(s)[0][1]);
  E.link(s, f.id, s.zones[1].id);
  A(m.check(s).every((v) => v[1]));
  E.unlink(s, f.id, r.id);
  E.tidy(s);
  A(!m.check(s)[0][1]);
});
test("문제8 바꿔보기 해법들", () => {
  const m = E.MISSIONS.find((x) => x.id === "m8"),
    s = m.make(),
    l = E.whatIf(s, [n(s, "업무 PC").id]).list;
  A(l.filter((x) => m.check(x.state).every((v) => v[1])).length >= 2);
});
test("L3 규칙: 없으면 통과, 있으면 나머지 차단", () => {
  const s = E.MISSIONS.find((x) => x.id === "m8").make(),
    z = E.newZone("업무", "internal", 800, 200, 200, 200),
    p = n(s, "업무 PC"),
    f = n(s, "파일 서버"),
    h = s.zones[1];
  s.zones.push(z);
  p.zone = z.id;
  const l = E.newGw("l3", "L3", 0, 0, [h.id, z.id]);
  s.gws.push(l);
  A(E.reach(s, p.id, f.id, 445).ok);
  l.rules = [E.allow(p.id, f.id, 22)];
  A(!E.reach(s, p.id, f.id, 445).ok);
});
test("망연계: 445만, 로그인 공격 차단", () => {
  const s = E.MISSIONS.find((x) => x.id === "m8").make(),
    z = E.newZone("업무", "internal", 800, 200, 200, 200),
    p = n(s, "업무 PC"),
    f = n(s, "파일 서버"),
    h = s.zones[1];
  s.zones.push(z);
  p.zone = z.id;
  f.ports = [445, 22];
  s.gws.push(E.newGw("bridge", "B", 0, 0, [h.id, z.id], { rules: [E.allow("any", "any", "any")] }));
  A(E.reach(s, p.id, f.id, 445).ok);
  A(!E.reach(s, p.id, f.id, 22).ok);
  A.equal(E.attack(s, [p.id]).nOwn, 0);
});
test("NAC, 메일, 암호화, 백업", () => {
  const s = E.MISSIONS.find((x) => x.id === "m8").make(),
    z = s.zones[1],
    a = n(s, "공격자"),
    f = n(s, "파일 서버"),
    p = n(s, "업무 PC");
  p.weak.mail = true;
  A.equal(E.attack(s, [a.id]).nOwn, 2);
  s.nodes.push(E.newNode("mailsec", "m", 0, 0, z.id));
  A.equal(E.attack(s, [a.id]).nOwn, 0);
  a.zone = z.id;
  A.equal(E.attack(s, [a.id]).nOwn, 1);
  s.nodes.push(E.newNode("nac", "n", 0, 0, z.id));
  A.equal(E.attack(s, [a.id]).nOwn, 0);
  f.def.bak = true;
  const R = () => E.ransom(s, E.attack(s, [p.id])).find((x) => x.name === "파일 서버");
  A(!R().ok);
  const b = E.newNode("backup", "b", 0, 0, z.id);
  s.nodes.push(b);
  A(R().ok);
  b.weak.pw = true;
  A(!R().ok);
  const d = E.newNode("db", "DB", 0, 0, z.id);
  d.weak.pw = true;
  d.def.enc = true;
  s.nodes.push(d);
  const l = () => E.attack(s, [p.id]).leaks.has(d.id);
  A(l());
  s.nodes.push(E.newNode("kms", "k", 0, 0, z.id));
  A(!l());
});
test("모든 장비를 만들고 저장→불러오기, 옛 저장 파일도 열림", () => {
  const s = E.EX.blank();
  for (const k in E.KINDS) s.nodes.push(E.newNode(k, E.KINDS[k].name, 100, 100, s.zones[0].id));
  for (const k in E.GW) s.gws.push(E.newGw(k, E.GW[k].name, 100, 100, [s.zones[0].id]));
  A.deepEqual(E.parse(JSON.stringify(s)), s);
  E.attack(s, [s.nodes[1].id]);
  const o = JSON.parse(JSON.stringify(E.EX.proxy()));
  o.nodes.forEach((x) => {
    delete x.def;
    delete x.weak.mail;
  });
  o.gws.forEach((x) => delete x.tls);
  A(E.serviceOk(E.parse(JSON.stringify(o))));
});
test("장비 많이 엉켜도 빠름", () => {
  const s = E.EX.full();
  for (let i = 0; i < 12; i++)
    s.gws.push(E.newGw("l3", "x" + i, 0, 0, [...s.zones.map((z) => z.id), ...s.gws.map((q) => q.id)]));
  E.tidy(s);
  const t0 = Date.now();
  E.attack(s, [n(s, "공격자").id]);
  const d = Date.now() - t0;
  A(d < 6000);
});

test("최악의 경우: 예상과 적용 결과 같음, 원본 안 바뀜", () => {
  for (const q of ["shop", "oneroom", "ticket", "proxy", "direct", "flat", "full"]) {
    const s = E.EX[q](),
      b = JSON.stringify(s);
    for (const x of s.nodes.filter((v) => v.kind !== "user" && !E.KINDS[v.kind].mg)) {
      const w = E.whatIf(s, [x.id], true);
      w.list.forEach((l) => {
        const r = E.attack(E.worst(l.state), [x.id]);
        A.equal(r.nOwn + "/" + r.nLeak, l.own + "/" + l.leak);
      });
      const R = E.attack(E.worst(s), [x.id]);
      R.touch.forEach((_, id) => A(E.whySafe(E.worst(s), R, id)));
    }
    A.equal(JSON.stringify(s), b);
  }
});

test("막힌 이유: 모든 예제에서 모든 장비 설명됨", () => {
  for (const q of ["shop", "oneroom", "ticket", "proxy", "direct", "flat", "full"])
    for (const bad of [0, 1]) {
      const s = bad ? E.worst(E.EX[q]()) : E.EX[q]();
      for (const x of s.nodes.filter((v) => v.kind !== "user" && !E.KINDS[v.kind].mg)) {
        const R = E.attack(s, [x.id]);
        E.explain(s, R).forEach((b) => {
          A(b.code && b.short && b.where, JSON.stringify(b));
          A(!/undefined/.test(JSON.stringify(b.rows)));
        });
      }
    }
});
test("막힌 이유 내용", () => {
  const s = E.EX.proxy(),
    x = E.explain(s, E.attack(s, [n(s, "WEB").id])),
    f = (m) => x.find((v) => v.name === m);
  A.equal(f("파일 서버").code, "rule");
  A(f("리버스 프록시").ok);
  A.equal(f("WAS").via, "리버스 프록시");
});

const all = (m, s) => m.check(s).every((v) => v[1]);
const FIX = {
  f1: (s) => g(s, "방화벽").rules.shift(),
  f2: (s) => {
    g(s, "방화벽").nat = [{ node: n(s, "WEB").id, port: 443 }];
  },
  f3: (s) => {
    n(s, "WAS").ports = [8080, 22];
  },
  f4: (s) => {
    g(s, "DB 방화벽").rules = [E.allow(n(s, "WAS").id, n(s, "DB").id, 3306)];
  },
  f5: (s) => E.link(s, g(s, "라우터").id, g(s, "방화벽").id),
  f6: (s) => {
    g(s, "재택용 VPN").rules[0].port = 22;
  },
};
E.FAULTS.forEach((m) => {
  test("고장 찾기 처음엔 고장, 고치면 풀림: " + m.title, () => {
    const s = m.make();
    A(!m.check(s)[0][1]);
    FIX[m.id](s);
    A(all(m, s), JSON.stringify(m.check(s)));
  });
  test("고장 찾기 전체 허용으로는 안 풀림: " + m.title, () => {
    const s = m.make();
    s.gws.forEach((x) => x.rules.unshift(E.allow("any", "any", "any")));
    A(!all(m, s));
  });
});
test("기초 과정을 순서대로 따라 하면 끝까지 진행됨", () => {
  const c = { test: {}, hack: { on: false, starts: [] } },
    run = (s, a, b, p) => {
      c.test = { a: n(s, a).id, b: n(s, b).id, p, r: E.reach(s, n(s, a).id, n(s, b).id, p) };
    },
    zone = (s, x) => s.zones.find((z) => z.name === x);
  const DO = {
    b1: [
      (s) => {
        n(s, "WEB").zone = zone(s, "DMZ").id;
      },
    ],
    b2: [
      (s) => run(s, "업무 PC", "WEB", 443),
      (s) => {
        n(s, "WEB").ports = [443];
      },
      (s) => run(s, "업무 PC", "WEB", 443),
    ],
    b3: [
      (s) => run(s, "업무 PC", "WEB", 443),
      (s) => {
        g(s, "방화벽").rules = [E.allow(n(s, "업무 PC").id, n(s, "WEB").id, "any")];
      },
      (s) => {
        g(s, "방화벽").rules[0].port = 443;
      },
    ],
    b4: [
      (s) => run(s, "사용자", "WEB", 443),
      (s) => {
        g(s, "방화벽").nat = [{ node: n(s, "WEB").id, port: 443 }];
      },
    ],
    b5: [
      (s) => {
        c.hack = { on: true, starts: [n(s, "WEB").id] };
        A.equal(E.attack(s, c.hack.starts).nLeak, 1);
      },
      (s) => {
        const z = E.newZone("DMZ", "dmz", 0, 0, 200, 200);
        s.zones.push(z);
        E.link(s, g(s, "방화벽").id, z.id);
        n(s, "WEB").zone = z.id;
      },
    ],
    b6: [
      (s) => {
        c.hack = { on: true, starts: [n(s, "업무 PC").id] };
        A.equal(E.attack(s, c.hack.starts).nLeak, 1);
      },
      (s) => {
        const z = E.newZone("DB 존", "db", 0, 0, 200, 200),
          f = E.newGw("fw", "새 방화벽", 0, 0, [zone(s, "내부 존").id, z.id], {
            rules: [E.allow(n(s, "WAS").id, n(s, "DB").id, 3306)],
          });
        s.zones.push(z);
        s.gws.push(f);
        n(s, "DB").zone = z.id;
      },
    ],
  };
  for (const l of E.LESSONS) {
    const s = l.make(),
      todo = [...DO[l.id]];
    for (const p of l.steps) {
      if (!p.check) continue;
      A(!p.check(s, c), l.title + " / " + p.t + ": 하기 전에 통과됨");
      todo.shift()(s);
      A(p.check(s, c), l.title + " / " + p.t + ": 했는데 통과 안 됨");
    }
    A.equal(todo.length, 0);
    A(l.steps.at(-1).quiz);
  }
});
test("문제 번호가 겹치지 않음", () => {
  const i = [...E.LESSONS, ...E.MISSIONS, ...E.FAULTS].map((x) => x.id);
  A.equal(new Set(i).size, i.length);
});

test("첫 화면(서점): 약점이 같아도 구역을 나누면 WEB에서 멈춤", () => {
  const f = (k) => {
    const s = E.EX[k]();
    A(E.serviceOk(s));
    return E.attack(s, [n(s, "공격자").id]);
  };
  const a = f("oneroom"),
    b = f("shop");
  A.deepEqual([a.nOwn >= 2, a.nLeak], [true, 1]);
  A.deepEqual([b.nOwn, b.nLeak], [1, 0]);
});
test("1분 체험: 마지막 장면에서는 하나도 안 뚫림", () => {
  const s = E.TOUR[3].make();
  A.equal(E.attack(s, [n(s, "공격자").id]).nOwn, 0);
});
test("서버 자체 방화벽: 같은 구역은 약속된 서버와 포트만", () => {
  const s = E.EX.oneroom(),
    q = (a, b, p) => E.reach(s, n(s, a).id, n(s, b).id, p);
  A(q("WEB", "WAS", 22).ok);
  n(s, "WAS").def.hfw = true;
  A(q("WEB", "WAS", 8080).ok);
  A.equal(q("WEB", "WAS", 22).code, "hostfw");
  A.equal(q("DB", "WAS", 8080).code, "hostfw");
  A(E.serviceOk(s));
});
test("꺼진 장비: 길이 끊기고, 예비 장비가 있으면 이어짐", () => {
  const s = E.EX.shop(),
    q = () => E.reach(s, n(s, "사용자").id, n(s, "WEB").id, 443);
  g(s, "방화벽 1").off = true;
  A.equal(q().code, "off");
  A(!E.serviceOk(s));
  g(s, "방화벽 1").ha = true;
  A(q().ok);
  n(s, "WAS").off = true;
  A(!E.serviceOk(s));
});
test("고장: L4 뒤의 WEB은 한 대 꺼져도 버팀, 나머지는 멈춤", () => {
  const s = E.EX.ticket(),
    ok = (x) => E.outage(s).find((v) => v.name === x).ok;
  A(E.serviceOk(s));
  A(ok("WEB 1") && ok("WEB 2"));
  ["방화벽 1", "방화벽 2", "방화벽 3", "L4 스위치", "WAS", "DB"].forEach((x) => A(!ok(x), x));
  n(s, "WEB 1").off = n(s, "WEB 2").off = true;
  A(!E.serviceOk(s));
});
test("고장: L4가 아니면 WEB이 두 대여도 대신 못 받음", () => {
  const s = E.EX.ticket();
  g(s, "L4 스위치").kind = "router";
  A(!E.outage(s).find((v) => v.name === "WEB 1").ok);
});
test("나가는 길: 규칙, 유해사이트 차단, DLP", () => {
  const s = E.MISSIONS.find((m) => m.id === "m9").make(),
    q = () => E.outbound(s, n(s, "WAS").id).code,
    f = g(s, "방화벽 1");
  A.equal(q(), "open");
  E.insert(s, f.id, s.zones[0].id, s.gws[s.gws.push(E.newGw("ndlp", "DLP", 0, 0, [])) - 1].id);
  A.equal(q(), "open");
  E.insert(s, f.id, g(s, "DLP").id, s.gws[s.gws.push(E.newGw("tls", "복호화", 0, 0, [])) - 1].id);
  A.equal(q(), "filter");
  A(E.serviceOk(s));
  g(s, "방화벽 2").rules.pop();
  A.equal(q(), "shut");
});
test("문제9~11 풀이", () => {
  const m = (id) => E.MISSIONS.find((x) => x.id === id);
  let s = m("m9").make();
  g(s, "방화벽 2").rules[1] = E.allow(n(s, "직원 PC").id, s.zones[0].id, 443);
  A(all(m("m9"), s));
  s = m("m10").make();
  n(s, "WAS").def.hfw = true;
  A(!all(m("m10"), s));
  n(s, "DB").def.hfw = true;
  A(all(m("m10"), s), JSON.stringify(m("m10").check(s)));
  s = m("m11").make();
  [...s.gws, n(s, "WAS"), n(s, "DB")].forEach((o) => (o.ha = true));
  A(all(m("m11"), s), JSON.stringify(E.outage(s)));
});
test("예전에 저장한 파일도 열림", () => {
  const s = E.EX.shop();
  [...s.nodes, ...s.gws].forEach((o) => {
    delete o.off;
    delete o.ha;
  });
  delete s.title;
  s.nodes.forEach((o) => delete o.def.hfw);
  A(E.serviceOk(E.parse(JSON.stringify(s))));
});
const G = require("../src/guide.js");
test("가이드: 모든 장비에 추천 자리와 연결법이 있음", () => {
  Object.keys({ ...E.KINDS, ...E.GW }).forEach((k) => {
    const x = G.of(k);
    A(x && x.at && x.link, k);
  });
  Object.keys(E.KINDS).forEach((k) => {
    const o = E.newNode(k, k, 0, 0, null);
    A(G.zonesFor({ zones: E.ROLES.map((r) => ({ role: r })) }, o).length, `${k}: 추천 구역이 없음`);
  });
});
const at = (kind, role) => {
  const s = E.EX.shop(),
    o = E.newNode(kind, kind, 0, 0, s.zones.find((z) => z.role === role).id);
  s.nodes.push(o);
  return G.place(s, o).level;
};
test("가이드: 놓은 자리 판정", () => {
  A.equal(at("honey", "dmz"), "good");
  A.equal(at("honey", "internal"), "good");
  A.equal(at("db", "dmz"), "bad");
  A.equal(at("was", "internet"), "bad");
  A.equal(at("web", "internal"), "ok");
  A.equal(at("kms", "db"), "bad");
  A.equal(at("dev", "internal"), "ok"); // 운영 WAS와 같은 구역
});
test("가이드: 길 중간 장비 판정", () => {
  const s = E.EX.shop(),
    f = g(s, "방화벽 1"),
    put = (kind, a, b) => {
      const x = E.newGw(kind, kind, 0, 0, []);
      s.gws.push(x);
      if (a) E.insert(s, a, b, x.id);
      return x;
    };
  A.equal(G.place(s, put("waf")).level, "none");
  A.equal(G.place(s, put("waf", f.id, s.zones[0].id)).level, "good");
  const ips = put("ips", g(s, "방화벽 3").id, s.zones[3].id);
  A.equal(G.place(s, ips).level, "bad"); // DB 앞은 인터넷 → WEB 길이 아님
  A.equal(G.place(s, put("tls", f.id, s.zones[1].id)).level, "good");
  const l2 = put("l2");
  l2.links = [s.zones[1].id, s.zones[3].id];
  A.equal(G.place(s, l2).level, "bad");
  const r = put("router");
  r.links = [s.zones[0].id, s.zones[2].id];
  A.equal(G.place(s, r).level, "bad");
});
test("가이드: 잘 나눈 예제에는 옮길 장비가 없고, 한 구역 예제에는 있음", () => {
  ["shop", "ticket", "proxy", "direct", "tier", "full", "vlan"].forEach((k) =>
    A.deepEqual(
      G.review(E.EX[k]()).filter((x) => x.level !== "ok"),
      [],
      k,
    ),
  );
  ["flat", "oneroom"].forEach((k) => A(G.review(E.EX[k]()).filter((x) => x.level === "bad").length >= 2, k));
});
test("가이드: 남은 할 일이 실제 상태를 따라감", () => {
  const s = E.EX.shop();
  [...s.nodes, ...s.gws].forEach((o) =>
    A(
      G.todo(s, o).every((t) => t[1]),
      `${o.name} ${JSON.stringify(G.todo(s, o))}`,
    ),
  );
  g(s, "방화벽 2").rules = [];
  A(G.todo(s, n(s, "WEB")).some((t) => !t[1] && /막혀/.test(t[2])));
  A(G.todo(s, g(s, "방화벽 2")).some((t) => !t[1]));
});
test("가이드: 라우터는 방화벽 바깥이면 좋은 자리, 방화벽이 없으면 옮기기", () => {
  const s = E.EX.full();
  A.equal(G.place(s, g(s, "라우터")).level, "good");
  g(s, "방화벽").kind = "l3";
  g(s, "방화벽").rules = [];
  A.equal(G.place(s, g(s, "라우터")).level, "bad");
});

/* 구역 크기 */
const boxes = (s) => [
  ...s.zones.map((z) => ({ n: z.name, l: z.x, t: z.y, r: z.x + z.w, b: z.y + z.h })),
  ...s.gws.map((o) => ({ n: o.name, l: o.x - 79, t: o.y - 27, r: o.x + 79, b: o.y + 27 })),
];
const clash = (s) => {
  const l = boxes(s),
    out = [];
  l.forEach((a, i) =>
    l.slice(i + 1).forEach((b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b && out.push(a.n + "/" + b.n)),
  );
  s.nodes.forEach((v) => {
    const z = E.find(s, v.zone);
    if (z && (v.x - 79 < z.x || v.x + 79 > z.x + z.w || v.y - 27 < z.y || v.y + 27 > z.y + z.h)) out.push(v.name);
  });
  return out;
};
test("모든 예제와 문제: 구역이 넉넉하고 서로 겹치지 않음", () => {
  const all = [...Object.entries(E.EX), ...[E.TOUR, E.MISSIONS, E.FAULTS, E.LESSONS].flat().map((m) => [m.t, m.make])];
  all.forEach(([k, f]) => {
    const s = f();
    A.deepEqual(clash(s), [], k);
    s.zones.forEach((z) => A(k === "full" || z.role === "internet" || (z.w >= 370 && z.h >= 230), k + " " + z.name));
  });
});
test("꽉 찬 구역에 계속 넣으면 넓어지고 겹치지 않음", () => {
  const s = E.EX.shop(),
    z = s.zones[1],
    h0 = z.h;
  for (let i = 0; i < 20; i++) {
    const p = E.seat(s, z);
    A(p, i + "번째 자리");
    s.nodes.push(E.newNode("web", "추가 " + i, p[0], p[1], z.id));
    A.deepEqual(clash(s), [], i + "번째");
  }
  A(z.h > h0);
});
test("그림 끝에 닿으면 넓히지 않고 그대로 둠", () => {
  const s = E.EX.shop(),
    b = JSON.stringify(s);
  A.equal(E.grow(s, s.zones[0], 1700, 230), false);
  A.equal(JSON.stringify(s), b);
});
test("구역 끝에 걸친 장비는 구역이 품음", () => {
  const s = E.EX.shop(),
    z = s.zones[1],
    v = n(s, "WEB");
  Object.assign(v, { x: z.x + z.w - 5, y: z.y + z.h - 5 });
  E.hold(s, z, v);
  A.deepEqual(clash(s), []);
});

test("바꿔 보기를 적용한 그림도 겹치지 않음", () => {
  Object.entries(E.EX).forEach(([k, f]) => {
    const s = f();
    s.nodes
      .filter((v) => v.kind !== "user")
      .forEach((v) =>
        E.whatIf(s, [v.id], true).list.forEach((x) => A.deepEqual(clash(x.state), [], k + " " + x.label)),
      );
  });
});

const Q = require("../src/answers.js");
const TASKS = [...E.MISSIONS, ...E.FAULTS];
TASKS.forEach((m) => {
  test("정답을 넣으면 정답 처리: " + m.title, () => {
    const a = Q.solve(m);
    A(
      Q.grade(m, a.state).every((x) => x.ok),
      JSON.stringify(Q.grade(m, a.state)),
    );
    A(a.diff.length && a.steps.length > 1);
    A.deepEqual(E.tidy(E.parse(JSON.stringify(a.state))), a.state);
  });
  test("틀리면 조건마다 이유가 나옴: " + m.title, () => {
    const s = m.make();
    A.equal(Q.LIST[m.id].miss.length, m.check(s).length);
    const look = (t) => {
      const before = JSON.stringify(t);
      Q.grade(m, t).forEach((x) => {
        A.equal(!!x.why, !x.ok, x.text);
        A(!/undefined|null|NaN|아직 만족하지/.test(x.why), x.text + ": " + x.why);
        x.at.forEach((id) => A(E.find(t, id), "없는 장비를 가리킴"));
      });
      A.equal(JSON.stringify(t), before);
    };
    look(s);
    A(Q.grade(m, s).some((x) => !x.ok && x.at.length) || m.id === "m6", "그림에 표시할 자리가 없음");
    // 장비를 지우거나, 끄거나, 구역 밖에 두거나, 모두 허용해도 멈추지 않고 이유를 말한다
    [s, Q.solve(m).state].forEach((base) => {
      base.nodes.concat(base.gws).forEach((o) => {
        [
          (t) => {
            t.nodes = t.nodes.filter((x) => x.id !== o.id);
            t.gws = t.gws.filter((x) => x.id !== o.id);
          },
          (t) => (E.find(t, o.id).off = true),
          (t) => (E.find(t, o.id).zone = null),
          (t) => (E.find(t, o.id).ports = []),
          (t) => (E.find(t, o.id).up = null),
          (t) => (E.find(t, o.id).weak = E.W({ pw: true, app: true, admin: true })),
          (t) => (E.find(t, o.id).weak = E.W()),
        ].forEach((f, i) => {
          if (i > 1 && base.gws.includes(o)) return;
          const t = E.clone(base);
          f(t);
          look(E.tidy(t));
        });
      });
      const t = E.clone(base);
      t.gws.forEach((x) => x.rules.unshift(E.allow("any", "any", "any")));
      look(t);
      t.gws.forEach((x) => (x.rules = []));
      look(t);
    });
  });
});

const ok = (s, a, b, p) => E.reach(s, n(s, a).id, n(s, b).id, p);
test("VLAN: 같은 구역이어도 번호가 다르면 L3나 방화벽이 있어야 통함", () => {
  const s = E.EX.oneroom(),
    z = s.zones[1];
  A(ok(s, "WEB", "WAS", 8080).same);
  n(s, "WAS").vlan = 20;
  // 방화벽이 구역에 이어져 있지만 규칙이 없다
  A.equal(ok(s, "WEB", "WAS", 8080).code, "rule");
  A.equal(ok(s, "WEB", "WAS", 8080).hops.length, 1);
  g(s, "방화벽").rules.push(E.allow(n(s, "WEB").id, `${z.id}@20`, 8080));
  A(ok(s, "WEB", "WAS", 8080).ok);
  A.equal(ok(s, "WEB", "WAS", 22).code, "port" === ok(s, "WEB", "WAS", 22).code ? "port" : "rule");
  // 같은 번호끼리는 바로 통한다
  n(s, "WEB").vlan = 20;
  A(ok(s, "WEB", "WAS", 22).same);
  // 방화벽을 떼면 이어 줄 장비가 없다
  n(s, "WEB").vlan = 10;
  g(s, "방화벽").links = [s.zones[0].id];
  A.equal(ok(s, "WEB", "WAS", 8080).code, "vlan");
  const l3 = E.newGw("l3", "L3", 0, 0, [z.id]);
  s.gws.push(l3);
  A(ok(s, "WEB", "WAS", 22).ok); // 규칙이 없으면 모두 통과
  l3.off = true;
  A.equal(ok(s, "WEB", "WAS", 22).code, "off");
  l3.off = false;
  l3.kind = "l2";
  A.equal(ok(s, "WEB", "WAS", 22).code, "vlan"); // L2는 길을 못 찾아 준다
});
test("VLAN: 구역 전체 번호, L2로 이은 두 구역", () => {
  const s = E.EX.shop();
  s.gws = [E.newGw("l2", "L2", 0, 0, [s.zones[2].id, s.zones[3].id])];
  A(ok(s, "WAS", "DB", 3306).ok);
  s.zones[2].vlan = 10;
  s.zones[3].vlan = 20;
  A.equal(ok(s, "WAS", "DB", 3306).code, "vlan");
  n(s, "DB").vlan = 10;
  A(ok(s, "WAS", "DB", 3306).ok);
  s.gws[0].kind = "l3";
  n(s, "DB").vlan = null;
  A(ok(s, "WAS", "DB", 3306).ok);
});
test("VLAN: 정리와 저장, IP 대역이 겹치지 않음", () => {
  const s = E.EX.vlan();
  A.deepEqual(E.parse(JSON.stringify(s)), s);
  A.equal(new Set(s.nodes.map((v) => E.ip(s, v.id))).size, s.nodes.length);
  const off = s.zones.find((z) => z.role === "office");
  A.equal(E.ip(s, off.id + "@20"), "10.10.4.64/27");
  A.equal(E.ip(s, n(s, "복합기").id), "10.10.4.74");
  A(E.iptables(s, g(s, "방화벽")).includes("-s 10.10.4.32/27"));
  off.vlan = 10; // 구역과 같은 번호는 따로 적지 않는다
  E.tidy(s);
  A.equal(n(s, "업무 PC").vlan, null);
  s.nodes = s.nodes.filter((v) => v.zone !== off.id);
  s.zones = s.zones.filter((z) => z !== off);
  E.tidy(s);
  A(!JSON.stringify(s.gws).includes("@")); // 지운 구역의 규칙은 남지 않는다
});
test("VLAN 예제: 서비스 정상, 선마다 통하고, 손님 노트북은 갇힘", () => {
  const s = E.EX.vlan();
  A(E.serviceOk(s));
  s.nodes.forEach((v) =>
    v.calls.forEach((c) =>
      A(E.reach(s, v.id, c.id, c.port).ok, v.name + JSON.stringify(E.reach(s, v.id, c.id, c.port))),
    ),
  );
  A.equal(E.attack(E.worst(s), [n(s, "손님 노트북").id]).nOwn, 0);
  const flat = E.clone(s);
  flat.nodes.forEach((v) => (v.vlan = null));
  A(E.attack(E.worst(flat), [n(flat, "손님 노트북").id]).nOwn > 0);
  A(G.todo(s, g(s, "L3 스위치")).every((t) => t[1]));
});
test("통신 선: 길을 열지는 않고, 자체 방화벽과 DB 접근제어는 알아봄", () => {
  const s = E.EX.shop(),
    call = (a, b, port) => n(s, a).calls.push({ id: n(s, b).id, port });
  call("WEB", "DB", 3306);
  A(!ok(s, "WEB", "DB", 3306).ok);
  A(E.serviceOk(s)); // 서비스 판정에는 넣지 않는다
  const f = E.EX.oneroom();
  n(f, "DB").def.hfw = true;
  A.equal(ok(f, "WEB", "DB", 3306).code, "hostfw");
  n(f, "WEB").calls.push({ id: n(f, "DB").id, port: 3306 });
  A(ok(f, "WEB", "DB", 3306).ok);
  f.nodes = f.nodes.filter((v) => v.name !== "DB");
  E.tidy(f);
  A.equal(n(f, "WEB").calls.length, 0);
});
test("통신 선: 프록시 뒤의 두 번째 WAS로도 공격이 전달됨", () => {
  const s = E.EX.proxy(),
    w2 = E.newNode("was", "WAS 2", 785, 700, n(s, "WAS").zone, { weak: E.W({ app: true }) });
  s.nodes.push(w2);
  g(s, "방화벽").rules.push(E.allow(n(s, "리버스 프록시").id, w2.id, 8080));
  const from = [n(s, "WEB").id];
  A(!E.attack(s, from).owned.has(w2.id));
  n(s, "리버스 프록시").calls.push({ id: w2.id, port: 8080 });
  A(E.attack(s, from).owned.has(w2.id));
});
test("가이드: 새 구역의 판정", () => {
  const put = (kind, role) => {
    const s = E.EX.shop();
    s.zones.push(E.newZone(role, role, 0, 0, 370, 230));
    const o = E.newNode(kind, kind, 0, 0, s.zones[4].id);
    s.nodes.push(o);
    return G.place(s, o);
  };
  [
    ["pam", "mgmt"],
    ["siem", "mgmt"],
    ["jump", "mgmt"],
    ["backup", "backup"],
    ["standby", "backup"],
    ["pc", "office"],
    ["dev", "dev"],
  ].forEach(([k, r]) => A.equal(put(k, r).level, "good", k));
  [
    ["was", "office"],
    ["web", "mgmt"],
    ["db", "backup"],
    ["pam", "partner"],
  ].forEach(([k, r]) => A.equal(put(k, r).level, k === "db" ? "ok" : "bad", k));
  E.ROLES.forEach((r) => {
    if (["internet", "cloud", "dmz", "internal", "db"].includes(r)) return;
    A(G.ZONE[r], r);
    Object.keys(E.KINDS).forEach((k) => A(put(k, r).why, k + r));
  });
});
