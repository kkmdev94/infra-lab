/* ===== 예제, 연습문제, 고장 찾기, 기초 과정 ===== */
const Scenarios = (() => {
  const E = typeof module !== "undefined" ? require("./engine.js") : Engine;
  const { newNode, newGw, newZone, allow, find, has, reach, attack, serviceOk, link, KINDS, W, DEF } = E;
  const by = (s, k) => s.nodes.find((n) => n.kind === k);
  const named = (s, n) => [...s.nodes, ...s.gws, ...s.zones].find((x) => x.name === n);
  function base() {
    const net = newZone("인터넷", "internet", 20, 30, 190, 740);
    return {
      net,
      s: {
        zones: [net],
        gws: [],
        nodes: [newNode("user", "사용자", 115, 120, net.id), newNode("attacker", "공격자", 115, 210, net.id)],
      },
    };
  }
  const EX = {
    // 첫 화면: 구역 네 개를 방화벽 세 대로 나눈 교과서식 구성
    shop() {
      const net = newZone("인터넷", "internet", 30, 40, 210, 210),
        dmz = newZone("DMZ", "dmz", 520, 40, 210, 210),
        inn = newZone("내부 존", "internal", 520, 410, 210, 210),
        dz = newZone("DB 존", "db", 30, 410, 210, 210);
      const u = newNode("user", "사용자", 135, 130, net.id),
        a = newNode("attacker", "공격자", 135, 205, net.id),
        w = newNode("web", "WEB", 625, 160, dmz.id, { weak: W({ app: true }) }),
        was = newNode("was", "WAS", 625, 530, inn.id, { ports: [8080, 22], weak: W({ pw: true }) }),
        db = newNode("db", "DB", 135, 530, dz.id, { weak: W({ pw: true }) });
      w.up = { id: was.id, port: 8080 };
      was.up = { id: db.id, port: 3306 };
      return {
        title: "가상의 온라인 서점",
        zones: [net, dmz, inn, dz],
        nodes: [u, a, w, was, db],
        gws: [
          newGw("fw", "방화벽 1", 380, 160, [net.id, dmz.id], {
            rules: [allow("any", w.id, 443)],
            nat: [{ node: w.id, port: 443 }],
          }),
          newGw("fw", "방화벽 2", 625, 330, [dmz.id, inn.id], { rules: [allow(w.id, was.id, 8080)] }),
          newGw("fw", "방화벽 3", 380, 530, [inn.id, dz.id], { rules: [allow(was.id, db.id, 3306)] }),
        ],
      };
    },
    // 서점과 서버도 약점도 같은데 한 구역에 몰아넣은 구성
    oneroom() {
      const net = newZone("인터넷", "internet", 30, 40, 210, 210),
        z = newZone("DMZ", "dmz", 520, 40, 210, 400),
        w = newNode("web", "WEB", 625, 160, z.id, { weak: W({ app: true }) }),
        was = newNode("was", "WAS", 625, 270, z.id, { ports: [8080, 22], weak: W({ pw: true }) }),
        db = newNode("db", "DB", 625, 380, z.id, { weak: W({ pw: true }) });
      w.up = { id: was.id, port: 8080 };
      was.up = { id: db.id, port: 3306 };
      return {
        title: "한 구역에 모두 둔 온라인 서점",
        zones: [net, z],
        nodes: [
          newNode("user", "사용자", 135, 130, net.id),
          newNode("attacker", "공격자", 135, 205, net.id),
          w,
          was,
          db,
        ],
        gws: [
          newGw("fw", "방화벽", 380, 160, [net.id, z.id], {
            rules: [allow("any", w.id, 443)],
            nat: [{ node: w.id, port: 443 }],
          }),
        ],
      };
    },
    // WEB 두 대를 L4 스위치로 나눈 구성. 방화벽, WAS, DB는 아직 한 대뿐이다
    ticket() {
      const s = EX.shop(),
        w = by(s, "web"),
        dmz = s.zones[1],
        w2 = newNode("web", "WEB 2", 865, 235, dmz.id, { up: { ...w.up } }),
        l4 = newGw("l4", "L4 스위치", 590, 160, [dmz.id]);
      s.title = "가상의 공연 예매 사이트";
      s.zones[1] = Object.assign(dmz, { x: 740, w: 250, h: 270 });
      Object.assign(s.zones[2], { x: 760 });
      Object.assign(w, { name: "WEB 1", x: 865, y: 145, weak: W() });
      Object.assign(by(s, "was"), { x: 865, weak: W() });
      by(s, "db").weak = W();
      s.nodes.push(w2);
      s.gws[1].x = 865;
      s.gws[1].y = 360;
      s.gws[2].x = 500;
      s.gws[0].links = [s.zones[0].id];
      s.gws[0].nat = [];
      s.gws[0].rules.push(allow("any", w2.id, 443));
      s.gws[1].rules.push(allow(w2.id, by(s, "was").id, 8080));
      l4.nat = [
        { node: w.id, port: 443 },
        { node: w2.id, port: 443 },
      ];
      s.gws.push(l4);
      link(s, s.gws[0].id, l4.id);
      return s;
    },
    // 방화벽 한 대가 가운데서 모든 구역을 잇는 구성
    proxy() {
      const net = newZone("인터넷", "internet", 30, 250, 210, 210),
        dmz = newZone("DMZ", "dmz", 330, 30, 210, 160),
        mid = newZone("중계 구역", "dmz", 680, 30, 210, 160),
        inn = newZone("내부 존", "internal", 680, 480, 210, 230),
        dz = newZone("DB 존", "db", 330, 480, 210, 160);
      const w = newNode("web", "WEB", 435, 130, dmz.id, { weak: W({ app: true }) }),
        px = newNode("proxy", "리버스 프록시", 785, 130, mid.id),
        was = newNode("was", "WAS", 785, 575, inn.id, { ports: [8080, 22] }),
        file = newNode("file", "파일 서버", 785, 655, inn.id),
        db = newNode("db", "DB", 435, 580, dz.id);
      w.up = { id: px.id, port: 443 };
      px.up = { id: was.id, port: 8080 };
      was.up = { id: db.id, port: 3306 };
      return {
        title: "가상의 도서관 예약 사이트",
        zones: [net, dmz, mid, inn, dz],
        nodes: [
          newNode("user", "사용자", 135, 340, net.id),
          newNode("attacker", "공격자", 135, 415, net.id),
          w,
          px,
          was,
          file,
          db,
        ],
        gws: [
          newGw("fw", "방화벽", 610, 335, [net.id, dmz.id, mid.id, inn.id, dz.id], {
            rules: [
              allow("any", w.id, 443),
              allow(w.id, px.id, 443),
              allow(px.id, was.id, 8080),
              allow(was.id, db.id, 3306),
            ],
            nat: [{ node: w.id, port: 443 }],
          }),
        ],
      };
    },
    tier() {
      const { s, net } = base();
      const dmz = newZone("DMZ", "dmz", 620, 60, 210, 170),
        inn = newZone("내부 존", "internal", 620, 330, 210, 420),
        dz = newZone("DB 존", "db", 1110, 330, 210, 180);
      const w = newNode("web", "WEB", 725, 155, dmz.id),
        was = newNode("was", "WAS", 725, 420, inn.id, { ports: [8080, 22] }),
        pc = newNode("pc", "업무 PC", 725, 510, inn.id),
        db = newNode("db", "DB", 1215, 420, dz.id),
        dev = newNode("pc", "재택 PC", 115, 690, net.id);
      w.up = { id: was.id, port: 8080 };
      was.up = { id: db.id, port: 3306 };
      s.zones.push(dmz, inn, dz);
      s.nodes.push(w, was, pc, db, dev);
      const r = newGw("router", "라우터", 320, 280, [net.id]),
        f = newGw("fw", "방화벽", 510, 280, [dmz.id, inn.id], {
          rules: [allow(net.id, w.id, 443), allow(w.id, was.id, 8080)],
          nat: [{ node: w.id, port: 443 }],
        });
      s.gws.push(
        r,
        f,
        newGw("fw", "DB 방화벽", 970, 420, [inn.id, dz.id], { rules: [allow(was.id, db.id, 3306)] }),
        newGw("vpn", "재택용 VPN", 415, 690, [net.id, inn.id], { mfa: true, rules: [allow(dev.id, was.id, 22)] }),
      );
      link(s, r.id, f.id);
      return s;
    },
    flat() {
      const { s, net } = base(),
        dmz = newZone("DMZ", "dmz", 470, 200, 300, 400);
      const w = newNode("web", "WEB", 620, 290, dmz.id, { ports: [443, 3389], weak: W({ app: true }) }),
        was = newNode("was", "WAS", 620, 370, dmz.id, { weak: W({ admin: true }) }),
        db = newNode("db", "DB", 620, 450, dmz.id, { weak: W({ pw: true }) }),
        f = newNode("file", "파일 서버", 620, 530, dmz.id, { weak: W({ pw: true }) });
      w.up = { id: was.id, port: 8080 };
      was.up = { id: db.id, port: 3306 };
      s.zones.push(dmz);
      s.nodes.push(w, was, db, f);
      s.gws.push(
        newGw("fw", "방화벽", 340, 400, [net.id, dmz.id], {
          rules: [allow("any", w.id, 443)],
          nat: [{ node: w.id, port: 443 }],
        }),
      );
      return s;
    },
    direct() {
      const s = EX.proxy(),
        px = by(s, "proxy"),
        w = by(s, "web"),
        was = by(s, "was");
      s.nodes = s.nodes.filter((n) => n !== px);
      w.up = { id: was.id, port: 8080 };
      was.weak.admin = true;
      s.gws.forEach((g) => {
        g.rules = g.rules.filter((r) => r.src !== px.id).map((r) => (r.dst === px.id ? allow(w.id, was.id, 8080) : r));
        g.nat = g.nat.map((n) => (n.node === px.id ? { node: was.id, port: 8080 } : n));
      });
      return s;
    },
    full() {
      const { s, net } = base();
      const dmz = newZone("DMZ", "dmz", 470, 200, 210, 200),
        inn = newZone("내부 존", "internal", 960, 200, 210, 570),
        dz = newZone("DB 존", "db", 1190, 330, 195, 150),
        mz = newZone("관리 존", "mgmt", 470, 500, 440, 270);
      const on = (o) => ({ ...DEF, ...o });
      const w = newNode("web", "WEB", 575, 300, dmz.id, { weak: W({ app: true }), log: true, def: on({ bak: true }) });
      const was = newNode("was", "WAS", 1065, 290, inn.id, {
          ports: [8080, 22],
          weak: W({ pw: true }),
          def: on({ gate: true, bak: true }),
        }),
        f = newNode("file", "파일 서버", 1065, 370, inn.id, {
          weak: W({ pw: true }),
          def: on({ otp: true, bak: true }),
        }),
        pc = newNode("pc", "업무 PC", 1065, 620, inn.id, { weak: W({ mail: true }), def: on({ edr: true }) }),
        nac = newNode("nac", "NAC", 1065, 700, inn.id);
      const db = newNode("db", "DB", 1287, 425, dz.id, {
        weak: W({ pw: true }),
        def: on({ gate: true, enc: true, bak: true }),
      });
      const m = [
          ["pam", 580, 580],
          ["dbac", 580, 650],
          ["otp", 580, 720],
          ["siem", 800, 580],
          ["backup", 800, 650],
          ["kms", 800, 720],
        ].map(([k, x, y]) => newNode(k, KINDS[k].name, x, y, mz.id)),
        edr = newNode("edr", "EDR 관리 서버", 1065, 540, inn.id);
      w.up = { id: was.id, port: 8080 };
      was.up = { id: db.id, port: 3306 };
      s.zones.push(dmz, inn, dz, mz);
      s.nodes.push(w, was, f, edr, pc, nac, db, ...m);
      const d = newGw("ddos", "디도스 방어", 330, 90, [net.id]),
        r = newGw("router", "라우터", 530, 90, []),
        wf = newGw("waf", "웹방화벽", 730, 90, []);
      const fw = newGw("fw", "방화벽", 820, 290, [dmz.id, inn.id, mz.id], {
        log: true,
        rules: [
          allow(net.id, w.id, 443),
          allow(w.id, was.id, 8080),
          allow(m[0].id, was.id, 22),
          allow(m[0].id, f.id, 445),
        ],
        nat: [{ node: w.id, port: 443 }],
      });
      const df = newGw("fw", "DB 방화벽", 1287, 240, [inn.id, dz.id], {
        rules: [allow(was.id, db.id, 3306), allow(m[1].id, db.id, 3306)],
      });
      s.gws.push(d, r, wf, fw, df);
      link(s, d.id, r.id);
      link(s, r.id, wf.id);
      link(s, wf.id, fw.id);
      fw.rules.push(allow(m[1].id, db.id, 3306));
      return s;
    },
    // 사무실을 VLAN으로 나누고 관리 존을 따로 둔 구성
    vlan() {
      const net = newZone("인터넷", "internet", 30, 40, 370, 230),
        dmz = newZone("DMZ", "dmz", 640, 40, 370, 230),
        mz = newZone("관리 존", "mgmt", 1250, 40, 370, 230),
        off = newZone("사무실 존", "office", 30, 420, 370, 230),
        inn = newZone("내부 존", "internal", 640, 420, 370, 230),
        dz = newZone("DB 존", "db", 1250, 420, 370, 230);
      const w = newNode("web", "WEB", 740, 130, dmz.id),
        was = newNode("was", "WAS", 740, 530, inn.id, { ports: [8080, 22], def: { ...DEF, gate: true } }),
        file = newNode("file", "파일 서버", 910, 590, inn.id),
        db = newNode("db", "DB", 1420, 560, dz.id),
        adm = newNode("pc", "관리자 PC", 1350, 130, mz.id),
        pam = newNode("pam", "서버 접근제어", 1350, 210, mz.id),
        siem = newNode("siem", "관제(SIEM)", 1520, 130, mz.id),
        pc = newNode("pc", "업무 PC", 300, 510, off.id, { vlan: 10, weak: W({ mail: true }) }),
        pr = newNode("printer", "복합기", 130, 510, off.id, { vlan: 20, weak: W({ admin: true }) }),
        guest = newNode("laptop", "손님 노트북", 130, 600, off.id, { vlan: 30 });
      w.up = { id: was.id, port: 8080 };
      was.up = { id: db.id, port: 3306 };
      was.calls = [{ id: file.id, port: 445 }];
      pc.calls = [
        { id: pr.id, port: 80 },
        { id: file.id, port: 445 },
      ];
      adm.calls = [{ id: pam.id, port: 443 }];
      pam.calls = [{ id: was.id, port: 22 }];
      const fw = newGw("fw", "방화벽", 520, 345, [net.id, dmz.id, mz.id, inn.id, dz.id], {
          log: true,
          rules: [
            allow("any", w.id, 443),
            allow(w.id, was.id, 8080),
            allow(was.id, db.id, 3306),
            allow(`${off.id}@10`, file.id, 445),
            allow(pam.id, was.id, 22),
          ],
          nat: [{ node: w.id, port: 443 }],
        }),
        l3 = newGw("l3", "L3 스위치", 215, 345, [off.id], {
          rules: [allow(`${off.id}@10`, pr.id, 80), allow(`${off.id}@10`, file.id, 445)],
        });
      const s = {
        title: "사무실을 VLAN으로 나눈 회사",
        zones: [net, dmz, mz, off, inn, dz],
        nodes: [
          newNode("user", "사용자", 130, 130, net.id),
          newNode("attacker", "공격자", 130, 210, net.id),
          ...[w, was, file, db, adm, pam, siem, pc, pr, guest],
        ],
        gws: [fw, l3],
      };
      link(s, l3.id, fw.id);
      return s;
    },
    blank() {
      return base().s;
    },
  };
  const blocked = (s, a, b, p) => !!a && !!b && !reach(s, a.id, b.id, p).ok;
  const can = (s, a, b, p) => !!a && !!b && reach(s, a.id, b.id, p).ok;
  const MISSIONS = [
    {
      id: "m1",
      title: "웹서버를 인터넷에 열기",
      goal: "방화벽에 NAT와 허용 규칙을 넣어 사용자가 WEB을 쓸 수 있게 하세요. 관리 포트(3389)는 열면 안 됩니다.",
      hint: "방화벽을 누르고 ① NAT에 WEB 443 추가 ② 규칙에 인터넷 → WEB 443 허용. 둘 다 있어야 통신이 됩니다.",
      make() {
        const { s, net } = base(),
          z = newZone("DMZ", "dmz", 470, 240, 230, 200),
          w = newNode("web", "WEB", 585, 340, z.id, { ports: [443, 3389] });
        s.zones.push(z);
        s.nodes.push(w);
        s.gws.push(newGw("fw", "방화벽", 340, 340, [net.id, z.id]));
        return s;
      },
      check: (s) => [
        ["사용자 → WEB 443 접속됨", can(s, by(s, "user"), by(s, "web"), 443)],
        [
          "공격자 → WEB 3389 차단됨",
          !!by(s, "web") && by(s, "web").ports.includes(3389) && blocked(s, by(s, "attacker"), by(s, "web"), 3389),
        ],
      ],
    },
    {
      id: "m2",
      title: "any 규칙 정리하기",
      goal: "모두 열려 있는 any 규칙을 없애고, 서비스는 유지하면서 관리 포트는 재택 PC에서만 접속되게 하세요.",
      hint: "규칙은 위에서부터 적용됩니다. any 규칙을 지우고 ① 인터넷 → WEB 443 ② 재택 PC → WEB 3389 두 개만 두세요.",
      make() {
        const s = MISSIONS[0].make(),
          g = s.gws[0],
          w = by(s, "web");
        w.weak.pw = true;
        s.nodes.push(newNode("pc", "재택 PC", 115, 600, s.zones[0].id));
        g.rules = [allow("any", "any", "any")];
        g.nat = [
          { node: w.id, port: 443 },
          { node: w.id, port: 3389 },
        ];
        return s;
      },
      check: (s) => [
        ["사용자 → WEB 443 접속됨", can(s, by(s, "user"), by(s, "web"), 443)],
        ["재택 PC → WEB 3389 접속됨", can(s, by(s, "pc"), by(s, "web"), 3389)],
        ["공격자 → WEB 3389 차단됨", blocked(s, by(s, "attacker"), by(s, "web"), 3389)],
      ],
    },
    {
      id: "m3",
      title: "DB를 별도 구역으로 옮기기",
      goal: "WEB이 해킹되어도 DB까지 바로 갈 수 없게 하세요. 서비스는 계속 되어야 합니다.",
      hint: "구역(DB 존)과 방화벽을 추가하고, 새 방화벽에 DMZ와 DB 존을 연결하세요. DB를 새 구역으로 끌어다 놓고 WAS → DB 3306만 허용하면 됩니다.",
      make() {
        const s = EX.flat();
        s.nodes = s.nodes.filter((n) => n.kind !== "file");
        by(s, "was").weak.admin = false;
        return s;
      },
      check: (s) => {
        const w = by(s, "web"),
          d = by(s, "db");
        return [
          ["서비스 정상", serviceOk(s) && !!by(s, "was") && !!by(s, "was").up],
          ["WEB → DB 직접 접속 차단됨", blocked(s, w, d, 3306) && d.ports.includes(3306)],
          ["WEB이 해킹되어도 정보 유출 없음", !!w && attack(s, [w.id]).nLeak === 0],
        ];
      },
    },
    {
      id: "m4",
      title: "리버스 프록시 넣기",
      goal: "WAS의 관리자 페이지를 당장 막을 수 없는 상황입니다. WEB이 해킹되어도 WAS가 장악되지 않게 하세요.",
      hint: "비어 있는 중계 구역에 리버스 프록시를 추가하고, WEB → 프록시 → WAS로 요청 전달 대상을 바꾸세요. 방화벽 규칙도 같이 바꿔야 합니다.",
      make() {
        return EX.direct();
      },
      check: (s) => {
        const w = by(s, "web"),
          was = by(s, "was");
        return [
          ["서비스 정상", serviceOk(s) && !!w && !!w.up],
          ["WAS 관리자 페이지는 켜진 그대로", !!was && was.weak.admin],
          ["WEB이 해킹되어도 WAS는 안전", !!w && !!was && !attack(s, [w.id]).owned.has(was.id)],
        ];
      },
    },
    {
      id: "m5",
      title: "종합: 한 구역에 몰린 서버 정리하기",
      goal: "모든 서버가 DMZ에 있습니다. 인터넷의 공격자가 어떤 정보도 가져가지 못하게 하고, WEB이 해킹되어도 정보 유출이 없게 하세요.",
      hint: "정답은 여러 가지입니다. 해킹 탭의 '바꿔 보기'로 어떤 조치가 효과 있는지 먼저 비교해 보세요.",
      make() {
        return EX.flat();
      },
      check: (s) => {
        const w = by(s, "web"),
          a = by(s, "attacker");
        return [
          ["서비스 정상", serviceOk(s) && !!by(s, "was") && !!by(s, "was").up],
          [
            "DB와 파일 서버가 그대로 있음",
            !!by(s, "db") && !!by(s, "file") && by(s, "db").ports.includes(3306) && by(s, "file").ports.includes(445),
          ],
          ["공격자가 정보를 못 가져감", !!a && attack(s, [a.id]).nLeak === 0],
          ["WEB이 해킹되어도 정보 유출 없음", !!w && attack(s, [w.id]).nLeak === 0],
        ];
      },
    },
    {
      id: "m6",
      title: "선을 이어서 길 만들기",
      goal: "장비는 다 놓여 있지만 선이 없습니다. 인터넷 → 라우터 → 방화벽 → DMZ 순서로 이어 사용자가 WEB을 쓸 수 있게 하세요.",
      hint: "위쪽 '선 잇기'를 누르고 인터넷 구역에서 라우터로 끌어다 놓으세요. 같은 방법으로 라우터 → 방화벽, 방화벽 → DMZ를 이으면 됩니다. 규칙과 NAT는 이미 들어 있습니다.",
      make() {
        const { s, net } = base(),
          z = newZone("DMZ", "dmz", 900, 240, 230, 200),
          w = newNode("web", "WEB", 1015, 340, z.id);
        s.zones.push(z);
        s.nodes.push(w);
        s.gws.push(
          newGw("router", "라우터", 400, 340, []),
          newGw("fw", "방화벽", 680, 340, [], { rules: [allow(net.id, w.id, 443)], nat: [{ node: w.id, port: 443 }] }),
        );
        return s;
      },
      check: (s) => {
        const u = by(s, "user"),
          w = by(s, "web"),
          r = u && w ? reach(s, u.id, w.id, 443) : { ok: false, gws: [] },
          k = r.gws.map((i) => find(s, i).kind);
        return [
          ["사용자 → WEB 443 접속됨", r.ok],
          ["라우터 다음에 방화벽을 지남", r.ok && k.indexOf("router") >= 0 && k.indexOf("router") < k.indexOf("fw")],
        ];
      },
    },
    {
      id: "m7",
      title: "길 중간에 보안 장비 끼우기",
      goal: "WEB에 취약점이 있는데 당장 패치할 수 없습니다. 선 중간에 장비를 넣어 공격자가 WEB을 장악하지 못하게 하세요.",
      hint: "인터넷과 방화벽 사이의 선을 누르고 왼쪽 장비를 누르면 중간에 들어갑니다. IPS만 넣으면 443이 암호화되어 있어 못 막습니다. 웹방화벽을 쓰거나, IPS와 SSL 복호화를 같이 넣어 보세요.",
      make() {
        const s = MISSIONS[0].make(),
          g = s.gws[0],
          w = by(s, "web"),
          z = find(s, w.zone);
        w.weak.app = true;
        w.ports = [443];
        g.rules = [allow(s.zones[0].id, w.id, 443)];
        g.nat = [{ node: w.id, port: 443 }];
        g.x = 800;
        z.x = 1000;
        w.x = 1115;
        return s;
      },
      check: (s) => {
        const a = by(s, "attacker"),
          w = by(s, "web");
        return [
          ["서비스 정상", serviceOk(s)],
          ["WEB의 약점은 그대로 있음", !!w && w.weak.app],
          ["공격자가 WEB을 장악하지 못함", !!a && !!w && !attack(s, [a.id]).owned.has(w.id)],
        ];
      },
    },
    {
      id: "m8",
      title: "비밀번호를 못 바꿀 때",
      goal: "파일 서버의 비밀번호가 약한데 당장 바꿀 수 없습니다. 업무 PC가 해킹되어도 파일 서버가 장악되지 않게 하세요. 파일 서버의 445 포트는 계속 열어둬야 합니다.",
      hint: "답은 여러 가지입니다. ① 2차 인증 서버를 추가하고 파일 서버에서 '관리 접속에 2차 인증' 켜기 ② 서버 접근제어를 추가하고 '접근제어로만 관리 접속' 켜기 ③ 파일 서버를 다른 구역으로 옮기고 방화벽 두기",
      make() {
        const { s } = base(),
          z = newZone("내부 존", "internal", 470, 200, 230, 330);
        s.zones.push(z);
        s.nodes.push(
          newNode("pc", "업무 PC", 585, 290, z.id),
          newNode("file", "파일 서버", 585, 380, z.id, { weak: W({ pw: true }) }),
        );
        return s;
      },
      check: (s) => {
        const p = by(s, "pc"),
          f = by(s, "file");
        return [
          ["약한 비밀번호와 445 포트는 그대로", !!f && !!f.zone && f.weak.pw && f.ports.includes(445)],
          ["업무 PC가 해킹되어도 파일 서버는 안전", !!p && !!p.zone && !!f && !attack(s, [p.id]).owned.has(f.id)],
        ];
      },
    },
    {
      id: "m9",
      title: "나가는 길 막기",
      goal: "내부 존 전체가 인터넷 어디로든 나갈 수 있습니다. WAS가 해킹되어도 자료를 인터넷으로 바로 보내지 못하게 하세요. 직원 PC의 인터넷(443)은 되어야 합니다.",
      hint: "방화벽 1이나 2에서 '내부 존 → 인터넷' 규칙의 출발을 직원 PC로, 포트를 443으로 좁혀 보세요. 들어오는 문만 잠그고 나가는 문을 열어 두면 자료를 빼내기 쉽습니다.",
      make() {
        const s = EX.shop(),
          z = s.zones[2];
        z.h = 290;
        s.nodes.push(newNode("pc", "직원 PC", 625, 625, z.id));
        s.gws.slice(0, 2).forEach((g) => g.rules.push(allow(z.id, s.zones[0].id, "any")));
        return s;
      },
      check: (s) => {
        const w = by(s, "was"),
          p = by(s, "pc"),
          out = (n, port) => (n && n.zone && E.outbound(s, n.id, port)) || null,
          ports = Object.keys(E.PORTS).map(Number);
        return [
          ["서비스 정상", serviceOk(s) && !!w],
          ["직원 PC는 인터넷 접속됨", !!out(p) && out(p).code !== "shut"],
          ["WAS는 인터넷으로 못 내보냄", !!out(w) && ports.every((x) => !out(w, x).ok)],
        ];
      },
    },
    {
      id: "m10",
      title: "같은 구역 안에서 막기",
      goal: "서버를 다른 구역으로 옮길 수 없고 비밀번호도 당장 못 바꿉니다. WEB이 해킹되어도 WAS와 DB는 안전하게 하세요.",
      hint: "방화벽은 구역 사이만 지킵니다. WAS와 DB를 눌러 '서버 자체 방화벽'을 켜 보세요. 방마다 문을 잠그는 것과 같습니다.",
      make: () => EX.oneroom(),
      check: (s) => {
        const [w, a, d] = ["web", "was", "db"].map((k) => by(s, k)),
          all = !!w && !!a && !!d,
          R = all && attack(s, [w.id]);
        return [
          ["서비스 정상", serviceOk(s) && all && !!w.up && !!a.up],
          [
            "세 서버가 같은 구역, 약한 비밀번호 그대로",
            all && !!w.zone && w.zone === a.zone && a.zone === d.zone && a.weak.pw && d.weak.pw,
          ],
          ["WEB이 해킹되어도 WAS와 DB는 안전", all && !R.owned.has(a.id) && !R.owned.has(d.id) && !R.leaks.size],
        ];
      },
    },
    {
      id: "m11",
      title: "하나가 꺼져도 버티기",
      goal: "WEB은 두 대라 한 대가 꺼져도 괜찮지만, 나머지는 한 대뿐입니다. 어느 장비가 하나 꺼져도 예매가 멈추지 않게 하세요.",
      hint: "고장 탭에서 '멈춤'으로 나온 장비에 예비 장비를 두세요. 하나만 고장 나도 전체가 멈추는 곳을 단일 장애점이라고 합니다.",
      make: () => EX.ticket(),
      check: (s) => {
        const o = E.outage(s);
        return [
          [
            "서비스 정상",
            serviceOk(s) && s.nodes.filter((n) => n.kind === "web" && n.up).length > 1 && !!(by(s, "was") || {}).up,
          ],
          [
            "어느 장비가 하나 꺼져도 정상",
            o.length > 0 && o.every((x) => x.ok) && ![...s.nodes, ...s.gws].some((x) => x.off),
          ],
        ];
      },
    },
  ];

  /* ----- 고장 찾기: 증상을 보고 원인을 찾아 고친다 ----- */
  const wide = (s) => s.gws.some((g) => g.rules.some((r) => r.act === "allow" && r.src === "any" && r.dst === "any"));
  const kept = (s) => {
    const a = by(s, "attacker"),
      w = by(s, "was"),
      d = by(s, "db");
    return !!a && !!w && !!d && !wide(s) && blocked(s, a, w, 8080) && blocked(s, a, d, 3306) && blocked(s, a, w, 22);
  };
  const fault = (id, title, goal, hint, cause, brk, extra) => ({
    id,
    title,
    goal,
    hint,
    cause,
    make() {
      const s = EX.tier();
      brk(s);
      return s;
    },
    check: (s) => [
      ...(extra
        ? [extra(s)]
        : [["홈페이지 접속됨", serviceOk(s) && !!(by(s, "web") || {}).up && !!(by(s, "was") || {}).up]]),
      ["다른 곳까지 열지 않음 (전체 허용 금지)", kept(s)],
    ],
  });
  const FAULTS = [
    fault(
      "f1",
      "규칙을 추가했더니 홈페이지가 멈췄어요",
      "어제 방화벽에 규칙을 하나 추가한 뒤로 고객이 홈페이지에 접속하지 못합니다.",
      "통신 확인 탭에서 사용자 → WEB 443을 눌러 몇 번 규칙에서 막히는지 보세요.",
      "맨 위에 '전체 차단' 규칙이 들어가 있었습니다. 규칙은 위에서부터 적용되므로 아래의 허용 규칙까지 가지 못했습니다. 지우거나 맨 아래로 내리면 됩니다.",
      (s) => named(s, "방화벽").rules.unshift({ act: "deny", src: "any", dst: "any", port: "any" }),
    ),
    fault(
      "f2",
      "방화벽을 새로 바꾼 뒤 접속이 안 돼요",
      "방화벽을 새 장비로 바꾸고 규칙은 똑같이 옮겼는데, 고객이 홈페이지에 접속하지 못합니다.",
      "규칙은 맞습니다. 인터넷에서 안쪽 서버를 찾아오려면 규칙 말고 하나가 더 필요합니다.",
      "NAT 설정을 옮기지 않았습니다. 공인 IP로 들어온 접속을 어느 서버로 보낼지 몰라서 막혔습니다.",
      (s) => {
        named(s, "방화벽").nat = [];
      },
    ),
    fault(
      "f3",
      "WAS를 다시 설치했더니 화면이 안 떠요",
      "WAS를 다시 설치한 뒤로 첫 화면만 나오고 조회가 되지 않습니다. 방화벽은 건드리지 않았습니다.",
      "WEB은 WAS의 몇 번 포트로 요청을 넘기나요? WAS는 그 포트를 열어두었나요?",
      "WAS가 8080이 아니라 80번으로 열려 있었습니다. 넘기는 쪽과 받는 쪽의 포트가 같아야 합니다.",
      (s) => {
        by(s, "was").ports = [80, 22];
      },
    ),
    fault(
      "f4",
      "DB 접속 오류가 나요",
      "DB 방화벽 규칙을 정리한 뒤로 'DB 연결 실패' 오류가 납니다.",
      "DB에 직접 접속하는 서버는 WEB인가요, WAS인가요? DB 방화벽 규칙의 출발지를 보세요.",
      "허용 규칙의 출발지가 WAS가 아니라 WEB이었습니다. 규칙은 실제로 접속을 거는 서버를 출발지로 써야 합니다.",
      (s) => {
        named(s, "DB 방화벽").rules = [allow(by(s, "web").id, by(s, "db").id, 3306)];
      },
    ),
    fault(
      "f5",
      "장비를 옮긴 뒤 전부 끊겼어요",
      "전산실에서 장비 자리를 옮긴 뒤로 외부에서 아무것도 접속되지 않습니다. 설정은 바꾸지 않았습니다.",
      "설정이 그대로라면 선을 의심하세요. 인터넷에서 방화벽까지 선을 따라가 보세요.",
      "라우터와 방화벽 사이의 선이 빠져 있었습니다. 설정을 보기 전에 선부터 확인하면 시간을 아낄 수 있습니다.",
      (s) => E.unlink(s, named(s, "라우터").id, named(s, "방화벽").id),
    ),
    fault(
      "f6",
      "재택 직원이 서버에 접속을 못 해요",
      "홈페이지는 잘 되는데, 재택 PC에서 WAS에 SSH(22)로 접속이 안 됩니다. VPN 연결은 성공합니다.",
      "VPN도 규칙이 있습니다. 허용된 포트가 재택 직원이 쓰는 포트와 같은지 보세요.",
      "VPN 규칙이 SSH(22)가 아니라 RDP(3389)를 허용하고 있었습니다. VPN에 연결됐다고 모든 곳에 접속되는 것은 아닙니다.",
      (s) => {
        named(s, "재택용 VPN").rules[0].port = 3389;
      },
      (s) => ["재택 PC → WAS 22 접속됨", serviceOk(s) && can(s, named(s, "재택 PC"), by(s, "was"), 22)],
    ),
  ];

  /* ----- 기초 따라하기: 읽기(d만) / 해보기(check) / 퀴즈(quiz) ----- */
  const tested = (c, a, b, port, ok) =>
    !!c.test.r &&
    !!a &&
    !!b &&
    c.test.a === a.id &&
    c.test.b === b.id &&
    Number(c.test.p) === port &&
    c.test.r.ok === ok;
  const LESSONS = [
    {
      id: "b1",
      title: "IP와 구역",
      sum: "주소와 동네 이야기",
      make() {
        const { s } = base(),
          z = newZone("DMZ", "dmz", 470, 260, 230, 200);
        s.zones.push(z);
        s.nodes.push(newNode("web", "WEB", 1000, 360, null));
        return s;
      },
      steps: [
        {
          t: "IP는 주소예요",
          d: "택배를 받으려면 집 주소가 필요하듯, 컴퓨터끼리 통신하려면 <b>IP</b>가 필요해요. 네모난 칸은 <b>구역</b>이고, 주소를 나눠 주는 동네라고 보면 돼요.",
        },
        {
          t: "WEB을 구역에 넣어 보세요",
          d: "점선으로 된 WEB은 아직 주소가 없어요. WEB을 끌어서 <b>DMZ</b> 안에 놓아 보세요.",
          check: (s) => {
            const w = by(s, "web");
            return !!w && (find(s, w.zone) || {}).role === "dmz";
          },
        },
        {
          t: "주소가 생겼어요",
          d: "WEB 아래에 <b>10.10.으로 시작하는 IP</b>가 보이죠? 회사 안에서만 쓰는 <b>사설 IP</b>예요. 왼쪽 사용자의 203.0.113. 주소는 인터넷에서 통하는 <b>공인 IP</b>예요.",
        },
        {
          t: "퀴즈",
          quiz: {
            q: "인터넷에 있는 고객이 10.10.2.10 같은 사설 IP로 바로 접속할 수 있을까요?",
            a: ["네, IP만 알면 돼요", "아니요, 회사 안에서만 통해요"],
            ok: 1,
            why: "사설 IP는 회사 내선번호 같은 거예요. 밖에서 걸려면 대표번호(공인 IP)가 필요해요. 이걸 이어 주는 NAT는 4번 과정에서 해볼게요.",
          },
        },
      ],
    },
    {
      id: "b2",
      title: "포트",
      sum: "서버에 달린 문",
      make() {
        const { s } = base(),
          z = newZone("내부 존", "internal", 470, 260, 420, 200);
        s.zones.push(z);
        s.nodes.push(newNode("pc", "업무 PC", 580, 360, z.id), newNode("web", "WEB", 780, 360, z.id, { ports: [] }));
        return s;
      },
      steps: [
        {
          t: "포트는 문이에요",
          d: "IP가 건물 주소라면 <b>포트</b>는 건물에 달린 문이에요. 443번 문은 웹, 22번 문은 서버 관리처럼 쓰임이 정해져 있어요.",
        },
        {
          t: "닫힌 문을 두드려 보세요",
          d: "오른쪽 <b>통신 확인</b> 탭에서 출발 <b>업무 PC</b>, 도착 <b>WEB</b>, 포트 <b>443</b>을 고르고 확인을 눌러 보세요.",
          check: (s, c) => tested(c, by(s, "pc"), by(s, "web"), 443, false),
        },
        {
          t: "문을 열어 보세요",
          d: "막혔죠? WEB을 누르고 <b>열어둘 포트</b>에서 <b>443</b>만 체크하세요.",
          check: (s) => {
            const w = by(s, "web");
            return !!w && w.ports.length === 1 && w.ports[0] === 443;
          },
        },
        {
          t: "다시 두드려 보세요",
          d: "통신 확인 탭에서 같은 접속을 다시 확인해 보세요.",
          check: (s, c) => tested(c, by(s, "pc"), by(s, "web"), 443, true),
        },
        {
          t: "퀴즈",
          quiz: {
            q: "안 쓰는 포트는 어떻게 하는 게 좋을까요?",
            a: ["나중에 쓸 수 있으니 열어 둔다", "닫아 둔다"],
            ok: 1,
            why: "문이 많을수록 도둑이 시도해 볼 곳도 많아져요. 쓰는 포트만 여는 것이 서버 보안의 기본이에요.",
          },
        },
      ],
    },
    {
      id: "b3",
      title: "방화벽",
      sum: "명단을 든 경비원",
      make() {
        const { s } = base(),
          a = newZone("업무 존", "internal", 300, 260, 210, 200),
          b = newZone("서버 존", "internal", 860, 260, 210, 200);
        s.zones.push(a, b);
        s.nodes.push(
          newNode("pc", "업무 PC", 405, 360, a.id),
          newNode("web", "WEB", 965, 360, b.id, { ports: [443, 22] }),
        );
        s.gws.push(newGw("fw", "방화벽", 685, 360, [a.id, b.id]));
        return s;
      },
      steps: [
        {
          t: "방화벽은 경비원이에요",
          d: "두 구역 사이의 <b>방화벽</b>은 명단(규칙)에 있는 접속만 통과시켜요. 지금은 명단이 비어 있어서 아무도 못 지나가요.",
        },
        {
          t: "막히는지 확인하세요",
          d: "<b>통신 확인</b> 탭에서 업무 PC → WEB <b>443</b>을 확인해 보세요.",
          check: (s, c) => tested(c, by(s, "pc"), by(s, "web"), 443, false),
        },
        {
          t: "명단에 올려 주세요",
          d: "방화벽을 누르고 <b>+ 규칙 추가</b>를 누르세요. 출발 <b>업무 PC</b>, 도착 <b>WEB</b>, 포트 <b>443</b>, 동작 <b>허용</b>으로 맞추면 돼요.",
          check: (s) => can(s, by(s, "pc"), by(s, "web"), 443),
        },
        {
          t: "필요한 것만 열렸나요?",
          d: "이 단계는 <b>22번이 막혀 있어야</b> 통과예요. 규칙의 포트를 '전체'로 했다면 443으로 바꾸세요.",
          check: (s) => can(s, by(s, "pc"), by(s, "web"), 443) && blocked(s, by(s, "pc"), by(s, "web"), 22),
        },
        {
          t: "퀴즈",
          quiz: {
            q: "규칙 1번이 '전체 차단', 2번이 'WEB 443 허용'이면 WEB에 접속될까요?",
            a: ["된다. 허용 규칙이 있으니까", "안 된다. 1번에서 이미 막힌다"],
            ok: 1,
            why: "규칙은 위에서부터 보고, 맞는 것이 나오면 거기서 끝나요. 순서가 바뀌면 결과도 바뀌어요.",
          },
        },
      ],
    },
    {
      id: "b4",
      title: "NAT",
      sum: "대표번호를 내선으로",
      make() {
        const { s, net } = base(),
          z = newZone("DMZ", "dmz", 620, 260, 230, 200),
          w = newNode("web", "WEB", 735, 360, z.id);
        s.zones.push(z);
        s.nodes.push(w);
        s.gws.push(newGw("fw", "방화벽", 415, 360, [net.id, z.id], { rules: [allow(net.id, w.id, 443)] }));
        return s;
      },
      steps: [
        {
          t: "규칙이 있는데도 안 돼요",
          d: "방화벽에 이미 <b>인터넷 → WEB 443 허용</b> 규칙이 있어요. <b>통신 확인</b> 탭에서 사용자 → WEB 443을 확인해 보세요.",
          check: (s, c) => tested(c, by(s, "user"), by(s, "web"), 443, false),
        },
        {
          t: "왜 막혔을까요?",
          d: "WEB의 주소는 회사 안에서만 통하는 사설 IP예요. 대표번호로 온 전화를 내선으로 돌려주듯, <b>공인 IP로 온 접속을 안쪽 서버로 넘기는 설정</b>이 NAT예요.",
        },
        {
          t: "NAT를 넣어 보세요",
          d: "방화벽을 누르고 아래쪽 <b>+ NAT 추가</b>를 눌러 <b>WEB 443</b>을 넣으세요. '공인 IP → 사설 IP'가 어떻게 바뀌는지도 보세요.",
          check: (s) => can(s, by(s, "user"), by(s, "web"), 443),
        },
        {
          t: "퀴즈",
          quiz: {
            q: "NAT만 넣고 허용 규칙을 지우면 접속될까요?",
            a: ["된다", "안 된다. 둘 다 있어야 한다"],
            ok: 1,
            why: "NAT는 길을 안내하고, 규칙은 통과를 허락해요. 역할이 달라서 둘 다 있어야 해요.",
          },
        },
      ],
    },
    {
      id: "b5",
      title: "DMZ",
      sum: "손님용 로비",
      make() {
        const { s, net } = base(),
          z = newZone("내부 존", "internal", 620, 400, 230, 300),
          w = newNode("web", "WEB", 735, 500, z.id, { weak: W({ app: true }) }),
          f = newNode("file", "파일 서버", 735, 600, z.id, { weak: W({ pw: true }) });
        s.zones.push(z);
        s.nodes.push(w, f);
        s.gws.push(
          newGw("fw", "방화벽", 415, 360, [net.id, z.id], {
            rules: [allow(net.id, w.id, 443)],
            nat: [{ node: w.id, port: 443 }],
          }),
        );
        return s;
      },
      steps: [
        {
          t: "손님과 금고가 한방에 있어요",
          d: "고객이 접속하는 WEB과 회사 파일 서버가 <b>같은 구역</b>에 있어요. 같은 구역끼리는 방화벽을 거치지 않아요.",
        },
        {
          t: "WEB을 해킹해 보세요",
          d: "WEB을 누르고 맨 아래 <b>이 장비가 해킹됐다면?</b>을 누르세요. 파일 서버까지 빨갛게 번지는지 보세요.",
          check: (s, c) => {
            const w = by(s, "web");
            return !!w && c.hack.on && c.hack.starts.includes(w.id);
          },
        },
        {
          t: "로비를 따로 만드세요",
          d: "① 왼쪽에서 구역 <b>DMZ</b>를 추가하고 ② <b>선 잇기</b>로 방화벽과 DMZ를 이은 다음 ③ <b>WEB을 DMZ로</b> 옮기세요.",
          check: (s) => {
            const w = by(s, "web"),
              f = by(s, "file");
            return (
              !!w &&
              !!f &&
              !!f.zone &&
              f.ports.includes(445) &&
              f.weak.pw &&
              (find(s, w.zone) || {}).role === "dmz" &&
              serviceOk(s) &&
              !attack(s, [w.id]).owned.has(f.id)
            );
          },
        },
        {
          t: "이제 안 번져요",
          d: "WEB은 여전히 뚫릴 수 있지만 파일 서버는 안전해요. 밖에 보여주는 서버를 따로 모아 둔 이 구역이 <b>DMZ</b>예요. 뚫리지 않게 하는 게 아니라 <b>뚫려도 번지지 않게</b> 하는 거예요.",
        },
        {
          t: "퀴즈",
          quiz: {
            q: "DMZ에 두면 안 되는 것은?",
            a: ["홈페이지 WEB", "고객정보 DB", "리버스 프록시"],
            ok: 1,
            why: "DMZ는 뚫릴 수 있다고 보고 만든 구역이에요. 뺏기면 안 되는 자료는 더 안쪽에 둬야 해요.",
          },
        },
      ],
    },
    {
      id: "b6",
      title: "DB 존",
      sum: "금고는 가장 안쪽에",
      make() {
        const s = EX.tier(),
          d = by(s, "db"),
          dz = find(s, d.zone),
          inn = named(s, "내부 존"),
          g = named(s, "DB 방화벽");
        s.zones = s.zones.filter((z) => z !== dz);
        s.gws = s.gws.filter((x) => x !== g);
        Object.assign(d, { zone: inn.id, x: 725, y: 610 });
        d.weak.pw = true;
        return s;
      },
      steps: [
        {
          t: "직원 PC와 DB가 같은 방에 있어요",
          d: "업무 PC, WAS, DB가 모두 <b>내부 존</b>에 있어요. DB에 접속해야 하는 건 WAS뿐인데 PC에서도 바로 닿아요.",
        },
        {
          t: "업무 PC를 해킹해 보세요",
          d: "업무 PC를 누르고 <b>이 장비가 해킹됐다면?</b>을 눌러 보세요. DB 정보가 유출돼요.",
          check: (s, c) => {
            const p = named(s, "업무 PC");
            return !!p && c.hack.on && c.hack.starts.includes(p.id);
          },
        },
        {
          t: "금고를 따로 만드세요",
          d: "① 구역 <b>DB 존</b>과 <b>방화벽</b>을 추가하고 ② 새 방화벽을 <b>내부 존</b>, <b>DB 존</b>과 이은 다음 ③ DB를 DB 존으로 옮기고 ④ 새 방화벽에 <b>WAS → DB 3306 허용</b> 규칙을 넣으세요.",
          check: (s) => {
            const p = named(s, "업무 PC"),
              d = by(s, "db");
            return (
              !!p &&
              !!p.zone &&
              !!d &&
              d.weak.pw &&
              d.ports.includes(3306) &&
              (find(s, d.zone) || {}).role === "db" &&
              serviceOk(s) &&
              !!by(s, "was").up &&
              attack(s, [p.id]).nLeak === 0
            );
          },
        },
        {
          t: "3단 구성이 완성됐어요",
          d: "<b>DMZ(WEB) → 내부 존(WAS) → DB 존(DB)</b>. 바깥에서 안쪽으로 한 단계씩만 갈 수 있어요. 많은 회사가 쓰는 기본 구성이에요.",
        },
        {
          t: "퀴즈",
          quiz: {
            q: "DB 존을 만들었는데 WAS가 해킹되면 DB는 안전할까요?",
            a: ["안전하다", "안전하지 않다. WAS는 DB에 접속할 수 있으니까"],
            ok: 1,
            why: "구역을 나누면 길이 줄어들 뿐, 남은 길은 여전히 지켜야 해요. 그래서 WAS 패치와 DB 계정 권한 관리도 같이 해야 해요.",
          },
        },
      ],
    },
  ];
  // 1분 체험: 같은 서버, 같은 약점인데 구역을 나누면 무엇이 달라지는지 네 장면으로 보여준다
  const TOUR = [
    {
      t: "가상의 온라인 서점입니다",
      d: "손님의 주문은 ①에서 ④ 순서로 전달됩니다. 주황 점은 약점입니다. WEB에는 아직 고치지 못한 구멍이 하나 있습니다.",
      next: "해커가 들어오면?",
      make: () => EX.shop(),
    },
    {
      t: "서버를 한곳에 몰아 두면 전부 뚫립니다",
      d: "홈페이지(WEB) 하나가 뚫렸는데, 같은 방에 있던 주문 처리 서버(WAS)와 고객정보(DB)까지 넘어갔습니다.",
      next: "방을 나누면?",
      hack: true,
      make: () => EX.oneroom(),
    },
    {
      t: "방을 나누면 WEB에서 멈춥니다",
      d: "서버도 약점도 똑같습니다. 방을 나누고 사이에 방화벽을 뒀을 뿐인데 고객정보는 안전합니다.",
      next: "장비를 하나 더 넣으면?",
      hack: true,
      make: () => EX.shop(),
    },
    {
      t: "웹방화벽을 넣으면 첫 구멍도 막힙니다",
      d: "이렇게 장비를 넣고 빼면서 무엇이 달라지는지 보는 도구입니다. 이제 직접 해 보세요.",
      hack: true,
      make() {
        const s = EX.shop();
        s.gws[0].waf = true;
        return s;
      },
    },
  ];
  // 좌표는 작게 적어 두고, 밖으로 내보낼 때 구역을 넉넉하게 넓힌다
  const ample = (f) => () => E.roomy(f()),
    each = (list) => list.map((m) => ({ ...m, make: ample(m.make) }));
  return Object.assign(E, {
    // full은 장비가 많아 넓히면 글자가 너무 작아지므로 그대로 둔다
    EX: Object.fromEntries(Object.entries(EX).map(([k, f]) => [k, k === "full" ? f : ample(f)])),
    TOUR: each(TOUR),
    MISSIONS: each(MISSIONS),
    FAULTS: each(FAULTS),
    LESSONS: each(LESSONS),
  });
})();
if (typeof module !== "undefined") module.exports = Scenarios;
