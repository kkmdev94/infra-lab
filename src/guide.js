/* ===== 놓을 자리와 연결 가이드: 장비마다 추천 자리, 연결법, 지금 그림 점검 ===== */
const Guide = (() => {
  const E = typeof module !== "undefined" ? require("./scenarios.js") : Scenarios;
  const { KINDS, GW, is, find, reach, isNet, facesNet, josa } = E;

  /* 서버와 단말
     at: 추천 자리, link: 연결법, tip: 주의, way: 그림으로 본 순서(* 가 이 장비)
     z: 구역별 판정 [good|ok|bad, 이유]. 없는 구역은 아래 BAD의 이유로 "옮기기" */
  const OUT = "방화벽 밖이라 누구나 바로 건드릴 수 있어요.",
    LOBBY = "밖에서 가장 먼저 닿는 구역이라, 여기가 뚫리면 같이 위험해져요.",
    VAULT = "DB 존에는 DB만 두는 게 좋아요. 다른 장비가 늘면 DB로 가는 길도 늘어요.";
  const BAD = { internet: OUT, dmz: LOBBY, db: VAULT, cloud: "회사 밖 건물이라 이 장비에는 잘 맞지 않아요." };
  const good = (t) => ["good", t],
    ok = (t) => ["ok", t],
    bad = (t) => ["bad", t];
  const NOLINE = "선은 안 이어도 돼요. 구역 안에 놓으면 됩니다.";
  const mgmt = {
    internal: good("직원만 들어오는 안쪽이라 관리용 장비를 두기 좋아요."),
    cloud: ok("클라우드형 제품이라면 괜찮아요."),
    db: ok("동작은 하지만 DB 존에는 DB만 두는 게 깔끔해요."),
  };
  const NODE = {
    user: {
      at: "인터넷",
      link: "인터넷에 놓으면 끝이에요. 서비스가 되는지 확인하는 기준이 됩니다.",
      way: ["*", "방화벽", "WEB"],
      z: {
        internet: good("고객은 인터넷에서 들어와요."),
        internal: ok("직원이라면 'PC'를 쓰는 게 더 정확해요."),
        cloud: ok("보통 고객은 인터넷에 둬요."),
        dmz: bad("DMZ는 서버를 두는 곳이에요. 고객은 인터넷에 두세요."),
        db: bad("고객이 DB 존 안에 있으면 안 돼요. 인터넷에 두세요."),
      },
    },
    attacker: {
      at: "인터넷 (밖에서 오는 해커)",
      link: "선은 필요 없어요. 해킹 탭에서 시작점으로 고르세요.",
      tip: "내부 존에 놓으면 '누가 몰래 노트북을 꽂은 상황'을 연습할 수 있어요.",
      z: {
        internet: good("밖에서 공격하는 가장 흔한 상황이에요."),
        cloud: ok("클라우드 안쪽까지 들어온 상황이에요."),
        dmz: ok("이미 DMZ까지 들어온 상황이에요."),
        internal: ok("몰래 꽂은 노트북이나 내부자 상황이에요."),
        db: ok("DB 존까지 들어온 최악의 상황이에요."),
      },
    },
    pc: {
      at: "사무실 존이나 내부 존 (재택 PC는 인터넷)",
      link: "구역에 놓으면 끝이에요. 서버를 관리하는 PC라면 방화벽에 그 PC → 서버의 관리 포트만 허용하세요.",
      tip: "서버와 PC는 구역을 나누면 더 좋아요. PC가 악성코드에 걸려도 서버로 바로 못 갑니다.",
      way: ["*", "방화벽", "서버"],
      z: {
        internal: good("직원 PC가 있는 자리예요."),
        internet: ok("재택 PC라면 맞아요. 회사 안으로는 VPN을 거쳐 들어오게 하세요."),
        cloud: ok("클라우드에 만든 업무용 PC라면 괜찮아요."),
        dmz: bad("손님이 드나드는 로비에 직원 PC를 둔 셈이에요. 내부 존으로 옮기세요."),
        db: bad("PC가 악성코드에 걸리면 DB가 바로 옆이에요. 내부 존으로 옮기세요."),
      },
    },
    vdi: {
      at: "내부 존",
      link: "직원 단말 → 가상 데스크톱 접속만 허용하고, 밖에서는 VPN을 거치게 하세요.",
      way: ["재택 PC", "VPN", "*", "업무 서버"],
      z: { internal: good("실제 작업이 이 안에서 일어나니 안쪽이 맞아요."), cloud: ok("클라우드형이라면 괜찮아요.") },
    },
    mobile: {
      at: "인터넷 (밖에서 쓰는 기기)",
      link: "회사 서버를 써야 하면 VPN이나 제로트러스트를 거치게 하세요.",
      way: ["*", "VPN", "업무 서버"],
      z: {
        internet: good("밖에서 들고 다니는 기기예요."),
        internal: ok("사내 와이파이에 붙은 기기예요. 손님용 무선은 구역을 따로 나누세요."),
        dmz: bad("DMZ는 서버 자리예요. 인터넷이나 내부 존에 두세요."),
        db: bad("휴대폰이 DB 옆에 있으면 안 돼요."),
      },
    },
    printer: {
      at: "내부 존",
      link: "직원 PC와 같은 구역이면 바로 쓸 수 있어요. 인터넷에서 들어오는 길은 열지 마세요.",
      tip: "관리자 페이지의 처음 비밀번호를 꼭 바꾸세요.",
      z: { internal: good("직원들이 쓰는 자리예요.") },
    },
    cctv: {
      at: "내부 존 (가능하면 CCTV만 따로 모은 구역)",
      link: "녹화 장비와만 통신하게 하고, 인터넷에서 바로 보이게 열지 마세요.",
      tip: "처음 비밀번호 그대로 두는 것이 가장 흔한 사고 원인이에요.",
      z: { internal: good("안쪽이라 밖에서 바로 못 봐요. 서버와 구역을 나누면 더 좋아요.") },
    },
    web: {
      at: "DMZ",
      link: "앞쪽 방화벽에 NAT와 '인터넷 → WEB 443' 허용을 넣고, 아래 '요청을 넘길 다음 서버'에서 WAS를 고르세요.",
      tip: "WEB이 DB에 직접 붙지 않게 하세요. WAS를 거치게 하면 WEB이 뚫려도 DB가 안전해요.",
      way: ["인터넷", "방화벽", "*", "방화벽", "WAS"],
      z: {
        dmz: good("손님을 맞는 서버라 로비(DMZ)가 맞아요."),
        cloud: good("클라우드에 WEB을 두는 것도 흔한 구성이에요. 앞에 방화벽을 두세요."),
        internal: ok("직원만 쓰는 사내 사이트면 괜찮아요. 고객이 쓰는 사이트면 DMZ로 옮기세요."),
        db: bad("고객이 드나드는 서버를 금고 안에 둔 셈이에요. DMZ로 옮기세요."),
      },
    },
    proxy: {
      at: "DMZ (업무 서버 바로 앞)",
      link: "앞 서버가 이 프록시로, 프록시는 WAS로 요청을 넘기게 하세요. 방화벽도 그 순서대로만 허용합니다.",
      tip: "앞 서버에서 WAS로 바로 가는 규칙이 남아 있으면 프록시를 건너뛸 수 있어요.",
      way: ["WEB", "*", "방화벽", "WAS"],
      z: {
        dmz: good("밖의 요청을 대신 받는 자리라 DMZ가 맞아요."),
        cloud: good("클라우드 앞단에 두는 것도 흔해요."),
        internal: ok("동작은 해요. 다만 밖의 요청을 처음 받는 서버면 DMZ가 낫습니다."),
      },
    },
    was: {
      at: "내부 존",
      link: "WEB(또는 프록시)이 이 서버로, 이 서버는 DB로 요청을 넘기게 하세요. 방화벽은 'WEB → WAS 8080'만 허용합니다.",
      tip: "인터넷에서 바로 들어오는 규칙이나 NAT는 넣지 마세요.",
      way: ["WEB", "방화벽", "*", "방화벽", "DB"],
      z: {
        internal: good("실제 업무를 처리하는 서버라 안쪽이 맞아요."),
        cloud: ok("모두 클라우드에 둔 구성이면 괜찮아요. WEB과 구역을 나누세요."),
        dmz: bad("WEB이 뚫리면 같은 구역이라 바로 번져요. 내부 존으로 옮기세요."),
        db: bad("WAS가 뚫리면 DB가 바로 옆이에요. 내부 존으로 옮기고 사이에 방화벽을 두세요."),
      },
    },
    db: {
      at: "DB 존",
      link: "WAS에서 '요청을 넘길 다음 서버'로 DB를 고르고, 방화벽은 'WAS → DB 3306'만 허용하세요.",
      tip: "WEB이나 직원 PC에서 DB로 바로 가는 길은 열지 마세요.",
      way: ["WAS", "방화벽", "*"],
      z: {
        db: good("가장 안쪽 금고 자리예요."),
        internal: ok("동작은 하지만 WAS가 뚫리면 같은 구역이라 바로 닿아요. DB 존으로 나누는 게 좋아요."),
        cloud: ok("클라우드 안에 DB 전용 구역이 있다면 괜찮아요."),
        dmz: bad("고객정보를 로비에 둔 셈이에요. DB 존으로 옮기세요."),
      },
    },
    file: {
      at: "내부 존",
      link: "필요한 사람이나 서버만 445로 붙게 하세요.",
      tip: "445는 인터넷에 절대 열지 마세요. 랜섬웨어가 가장 좋아하는 문이에요.",
      way: ["직원 PC", "방화벽", "*"],
      z: {
        internal: good("직원만 쓰는 문서라 안쪽이 맞아요."),
        db: ok("중요한 파일만 모았다면 괜찮아요. 다만 DB와는 구역을 나누는 게 좋아요."),
        cloud: ok("클라우드 저장소라면 괜찮아요. 누구나 볼 수 있게 열렸는지 꼭 확인하세요."),
      },
    },
    mail: {
      at: "DMZ (밖과 메일을 주고받는 창구)",
      link: "인터넷 → 메일 서버 443만 열고, 앞에 메일 보안을 두세요.",
      tip: "실제로는 창구만 DMZ에 두고 메일함은 내부 존에 나눠 두기도 해요.",
      way: ["인터넷", "방화벽", "*"],
      z: {
        dmz: good("밖과 직접 주고받는 서버라 DMZ가 맞아요."),
        cloud: good("클라우드 메일을 쓰는 회사가 많아요."),
        internal: ok("메일함 서버라면 괜찮아요. 밖과 직접 주고받는 창구는 DMZ에 두세요."),
      },
    },
    dns: {
      at: "내부 존 (직원용), DMZ (고객에게 우리 주소를 알려주는 용)",
      link: "직원용은 회사 안에서만 물어볼 수 있게 하세요. 관리 포트(22)는 관리자만 허용합니다.",
      tip: "이 연습기는 DNS가 쓰는 53번 포트를 다루지 않아요.",
      z: {
        internal: good("직원용 DNS 자리예요."),
        dmz: good("우리 사이트 주소를 밖에 알려주는 DNS 자리예요."),
        cloud: good("클라우드 DNS도 많이 써요."),
      },
    },
    ad: {
      at: "관리 존 (없으면 내부 존)",
      link: "직원 PC에서 로그인에 필요한 통신만 받고, 관리 접속(3389)은 관리자만 허용하세요.",
      tip: "회사 계정이 전부 들어 있어요. 여기가 뚫리면 회사 PC가 전부 넘어갈 수 있어요.",
      z: {
        internal: good("안쪽이 맞아요. 관리 구역으로 따로 떼면 더 좋아요."),
        cloud: ok("클라우드형 계정 서비스라면 괜찮아요."),
        db: ok("밖에서는 멀지만 DB와 섞지 않는 게 좋아요."),
        dmz: bad("회사 전체 계정을 로비에 둔 셈이에요. 내부 존으로 옮기세요."),
      },
    },
    dev: {
      at: "개발 존 (운영 서버와 다른 구역)",
      link: "'개발 존'에 두고, 운영 쪽으로 가는 길은 막아 두세요.",
      tip: "개발 서버는 관리가 느슨해서 먼저 뚫리는 일이 많아요. 진짜 고객정보도 넣지 마세요.",
      z: { internal: good("안쪽이 맞아요."), cloud: ok("클라우드에 개발 환경을 따로 두는 것도 흔해요.") },
    },
    relay: {
      at: "DMZ",
      link: "제휴사 ↔ 연계 서버는 VPN으로 잇고, 연계 서버 → 내부 서버는 필요한 포트만 허용하세요.",
      way: ["제휴사", "VPN", "*", "방화벽", "WAS"],
      z: {
        dmz: good("밖의 기관과 만나는 창구라 DMZ가 맞아요."),
        internal: ok("VPN으로만 만난다면 괜찮아요. 업무 서버와는 구역을 나누는 게 좋아요."),
        cloud: ok("클라우드에서 연계한다면 괜찮아요."),
      },
    },
    pam: {
      at: "관리 존 (없으면 내부 존)",
      link: "방화벽에 '접근제어 → 서버 22·3389'를 허용하고, 서버마다 '서버 접근제어로만 관리 접속'을 켜세요.",
      tip: "직원 PC → 서버로 바로 가는 관리 규칙은 지워야 의미가 있어요.",
      way: ["관리자 PC", "*", "방화벽", "서버"],
      z: mgmt,
    },
    dbac: {
      at: "관리 존 (없으면 내부 존)",
      link: "방화벽에 'DB 접근제어 → DB 3306'을 허용하고, DB에서 'DB 접근제어로만 접속'을 켜세요.",
      way: ["DB 담당자", "*", "방화벽", "DB"],
      z: { ...mgmt, db: good("DB 바로 앞에 두는 구성도 흔해요.") },
    },
    otp: {
      at: "내부 존",
      link: `${NOLINE} 지킬 서버에서 '관리 접속에 2차 인증'을 켜세요.`,
      z: { ...mgmt, cloud: good("클라우드형 2차 인증을 많이 써요.") },
    },
    iam: {
      at: "내부 존",
      link: `${NOLINE} 실제로는 각 시스템의 로그인을 이쪽으로 연결합니다.`,
      z: { ...mgmt, cloud: good("클라우드형 계정관리를 많이 써요.") },
    },
    nac: {
      at: "내부 존 (직원 PC와 같은 구역)",
      link: `${NOLINE} 이 연습기에서는 NAC가 놓인 구역만 지켜요.`,
      way: ["낯선 노트북", "*", "내부 존"],
      z: {
        internal: good("낯선 기기가 꽂힐 수 있는 사무실에 두는 게 맞아요."),
        dmz: ok("동작은 하지만 직원 PC가 있는 내부 존에 두는 게 효과가 커요."),
        db: ok("동작은 하지만 직원 PC가 있는 내부 존이 먼저예요."),
      },
    },
    edr: {
      at: "내부 존",
      link: `${NOLINE} 지킬 PC와 서버에서 'EDR 설치'를 켜세요.`,
      tip: "관리 서버만 놓고 PC에 설치하지 않으면 아무것도 못 막아요.",
      z: { ...mgmt, cloud: good("클라우드형 EDR을 많이 써요.") },
    },
    av: { at: "내부 존", link: `${NOLINE} 실제로는 PC마다 백신을 설치하고 여기서 업데이트를 내려보냅니다.`, z: mgmt },
    mailsec: {
      at: "DMZ (메일 서버 앞)",
      link: `${NOLINE} 실제로는 밖에서 온 메일이 여기를 먼저 거쳐 메일 서버로 갑니다.`,
      way: ["인터넷", "*", "메일 서버", "직원 PC"],
      z: {
        dmz: good("밖에서 온 메일을 먼저 거르는 자리예요."),
        cloud: good("클라우드형 메일 보안도 흔해요."),
        internal: ok("동작은 해요. 밖에서 온 메일을 먼저 거르려면 DMZ가 낫습니다."),
      },
    },
    sandbox: {
      at: "내부 존 (다른 서버와 떨어뜨려서)",
      link: `${NOLINE} 실제로는 메일 보안이나 방화벽이 의심 파일을 여기로 보냅니다.`,
      tip: "진짜 악성코드를 실행해 보는 곳이라 업무 서버로 가는 길은 막아 둡니다.",
      way: ["메일 보안", "*"],
      z: {
        ...mgmt,
        internal: good("안쪽에 두되 업무 서버와는 떨어뜨리세요."),
        dmz: ok("메일 보안 옆에 두는 구성도 있어요."),
        cloud: good("클라우드형도 흔해요."),
      },
    },
    kms: {
      at: "내부 존 (DB와 다른 구역)",
      link: `${NOLINE} DB에서 'DB 암호화'를 켜세요.`,
      tip: "열쇠를 금고 안에 같이 두면 금고가 털릴 때 열쇠도 같이 털려요.",
      z: {
        ...mgmt,
        db: bad("금고 안에 열쇠를 같이 둔 셈이에요. 관리 존으로 옮기세요."),
        cloud: good("클라우드형 키 관리도 흔해요."),
      },
    },
    backup: {
      at: "백업 존 (원본 서버와 다른 구역)",
      link: "'백업 존'을 만들어 따로 두고, 지킬 서버에서 '백업 받기'를 켜세요.",
      tip: "원본과 같은 구역이면 랜섬웨어에 같이 당할 수 있어요.",
      way: ["서버", "방화벽", "*"],
      z: {
        internal: good("안쪽이 맞아요. 원본 서버와 구역을 나누면 더 좋아요."),
        cloud: good("멀리 떨어진 사본이라 좋아요."),
        db: ok("DB와 같이 당할 수 있어요. 구역을 나누는 게 좋아요."),
      },
    },
    dlp: { at: "내부 존", link: `${NOLINE} 실제로는 직원 PC마다 프로그램을 설치합니다.`, z: mgmt },
    drm: { at: "내부 존", link: `${NOLINE} 실제로는 직원 PC마다 프로그램을 설치합니다.`, z: mgmt },
    pms: {
      at: "내부 존",
      link: `${NOLINE} 실제로는 여기만 인터넷에서 업데이트를 받아 오고, 나머지 장비는 여기서 받아 갑니다.`,
      way: ["업데이트 사이트", "방화벽", "*", "PC·서버"],
      z: { ...mgmt, dmz: ok("업데이트를 받아 오는 중계 서버라면 DMZ에 두기도 해요.") },
    },
    siem: {
      at: "관리 존 (없으면 내부 존)",
      link: `${NOLINE} 방화벽과 서버에서 '로그를 관제로 보내기'를 켜세요.`,
      tip: "로그를 보내는 장비가 없으면 눈을 감고 있는 것과 같아요.",
      way: ["방화벽·서버 로그", "*", "담당자"],
      z: { ...mgmt, cloud: good("클라우드형 관제도 많이 써요.") },
    },
    ids: {
      at: "DMZ나 내부 존 (지켜볼 구역 안)",
      link: `${NOLINE} 이 연습기에서는 놓인 구역만 지켜봐요. 실제로는 스위치에서 통신을 복사해 받습니다.`,
      tip: "길 중간에 끼우는 장비가 아니에요. 막으려면 IPS를 선 중간에 넣으세요.",
      z: {
        dmz: good("밖에서 들어온 공격을 가장 먼저 볼 수 있어요."),
        internal: good("안에서 번지는 공격을 볼 수 있어요."),
        db: good("DB를 노리는 움직임을 볼 수 있어요."),
        cloud: good("클라우드 안의 움직임을 볼 수 있어요."),
        internet: bad("방화벽 밖은 하루 종일 공격투성이라 알림이 너무 많아져요. DMZ나 내부 존에 두세요."),
      },
    },
    honey: {
      at: "DMZ나 내부 존 (진짜 서버 옆)",
      link: "진짜 서버와 선을 잇거나 요청을 넘기지 마세요. 아무도 쓸 일이 없어야, 누가 건드렸을 때 바로 수상하다는 걸 알 수 있어요.",
      tip: "진짜 고객정보나 실제로 쓰는 비밀번호는 넣지 마세요. 실무에서는 허니팟이 뚫려도 번지지 않게, 허니팟에서 나가는 통신을 막아 두거나 전용 구역에 따로 둡니다.",
      way: ["침입자", "*", "담당자에게 알림"],
      z: {
        dmz: good("밖에서 들어온 침입자를 WEB 옆에서 일찍 알아챌 수 있어요."),
        internal: good("이미 안으로 들어온 침입자를 잡기 좋아요. 직원이 건드릴 일이 없어 헛알림도 적어요."),
        cloud: good("클라우드 안을 뒤지는 침입자를 알아챌 수 있어요."),
        internet: ok("연구용으로는 써요. 하지만 자동 공격이 쏟아져 진짜 위협을 가려내기 어려워요."),
        db: ok("DB를 노리는 침입자를 잡을 수는 있어요. 다만 금고 안에 미끼를 두는 셈이라 DMZ나 내부 존을 먼저 권해요."),
      },
    },
    soar: {
      at: "내부 존 (관제 옆)",
      link: `${NOLINE} 실제로는 관제(SIEM)가 찾은 위협을 받아 방화벽에 차단을 지시합니다.`,
      way: ["관제", "*", "방화벽 차단"],
      z: mgmt,
    },
    log: {
      at: "관리 존 (없으면 내부 존)",
      link: `${NOLINE} 실제로는 서버와 방화벽이 여기로 기록을 보냅니다.`,
      tip: "기록을 남기는 서버와 떨어뜨려야 해커가 흔적을 못 지워요.",
      z: mgmt,
    },
    nms: { at: "관리 존 (없으면 내부 존)", link: `${NOLINE} 실제로는 여기서 장비마다 상태를 물어봅니다.`, z: mgmt },
    scan: {
      at: "관리 존 (없으면 내부 존)",
      link: `${NOLINE} 실제로는 검사할 때만 서버로 가는 길을 열어 둡니다.`,
      tip: "모든 서버에 닿는 장비라, 뚫리면 지도를 통째로 넘겨주는 셈이에요.",
      z: mgmt,
    },
    ntp: { at: "내부 존", link: `${NOLINE} 실제로는 모든 장비가 여기에 시간을 물어봅니다.`, z: mgmt },
  };
  Object.assign(NODE, {
    kiosk: {
      at: "사무실 존 (직원 PC와 다른 VLAN)",
      link: "직원 PC와 VLAN 번호를 다르게 주고, 꼭 필요한 서버로 가는 규칙만 넣으세요.",
      tip: "손님이 직접 만지는 단말이라 회사 안쪽으로 가는 길은 막아 두세요.",
      z: {
        internal: ok("동작은 해요. 업무 서버와는 구역이나 VLAN을 나누세요."),
        dmz: ok("손님용 단말만 따로 모은 구역이라면 괜찮아요."),
      },
    },
    ipphone: {
      at: "사무실 존 (전화용 VLAN)",
      link: "직원 PC와 VLAN 번호를 다르게 주세요.",
      tip: "전화를 따로 나누면 통화 품질도 지키고, PC가 감염돼도 전화기로 못 번져요.",
      z: { internal: ok("동작은 해요. 서버와는 구역이나 VLAN을 나누세요.") },
    },
    batch: {
      at: "내부 존",
      link: "자료를 가져올 서버까지 선을 긋고, 방화벽에 그 통신만 허용하세요.",
      way: ["*", "방화벽", "DB"],
      z: { internal: good("업무 서버와 함께 쓰는 자리예요."), cloud: ok("클라우드에서 돌리는 구성도 있어요.") },
    },
    standby: {
      at: "백업 존 (운영 서버와 다른 구역)",
      link: "운영 서버에서 여기까지 선을 긋고, 자료를 맞추는 통신만 허용하세요.",
      tip: "대신하려고 둔 서버라, 운영 서버와 같이 당하지 않게 떨어뜨려 두세요.",
      way: ["운영 서버", "방화벽", "*"],
      z: {
        internal: ok("동작은 해요. 운영 서버와 같이 당하지 않게 구역을 나누면 더 좋아요."),
        cloud: good("멀리 떨어져 있어 재해에 강해요."),
      },
    },
    cicd: {
      at: "개발 존이나 관리 존",
      link: "여기서 운영 서버로 가는 관리 포트만 허용하고, 반대 방향은 막으세요.",
      tip: "여기가 뚫리면 해커가 만든 프로그램이 운영 서버에 올라갈 수 있어요.",
      way: ["개발 서버", "*", "방화벽", "운영 서버"],
      z: {
        internal: ok("동작은 해요. 업무 서버와는 구역을 나누는 게 좋아요."),
        cloud: ok("클라우드형 배포 도구도 흔해요."),
      },
    },
    jump: {
      at: "관리 존 (없으면 내부 존)",
      link: "관리자 PC → 점프 서버, 점프 서버 → 서버 22·3389 순서로만 허용하세요.",
      tip: "직원 PC → 서버로 바로 가는 관리 규칙은 지워야 의미가 있어요.",
      way: ["관리자 PC", "*", "방화벽", "서버"],
      z: { ...mgmt, dmz: ok("외부에서 관리할 때 DMZ에 두기도 해요. VPN을 같이 쓰세요.") },
    },
    crypt: {
      at: "관리 존 (없으면 내부 존)",
      link: `${NOLINE} 실제로는 WAS나 DB가 여기에 암호로 바꿔 달라고 요청합니다.`,
      tip: "열쇠는 여기 말고 암호키 관리 장비에 따로 두세요.",
      way: ["WAS·DB", "*", "암호키 관리"],
      z: mgmt,
    },
    wips: { at: "관리 존 (없으면 내부 존)", link: `${NOLINE} 실제로는 사무실 천장에 감지기를 달아 씁니다.`, z: mgmt },
  });
  NODE.laptop = NODE.pc;
  NODE.ndr = NODE.ids;
  NODE.nas = NODE.file;
  NODE.apigw = {
    ...NODE.proxy,
    at: "DMZ (API를 처리하는 서버 앞)",
    link: "앱이나 WEB이 이 장비로, 이 장비는 WAS로 요청을 넘기게 하세요.",
    way: ["앱·WEB", "*", "방화벽", "WAS"],
  };

  /* 길 중간 장비 */
  const FRONT = "인터넷에서 WEB으로 가는 선(방화벽 앞이나 뒤)을 누른 뒤, 왼쪽에서 이 장비를 누르면 중간에 들어가요.";
  const fire = {
    at: "구역과 구역 사이",
    link: "양쪽 구역에 선을 잇고, 필요한 통신만 허용 규칙에 넣으세요. 인터넷과 맞닿으면 NAT도 필요해요.",
    tip: "'전체(any) → 전체(any)' 허용은 문을 활짝 열어 둔 것과 같아요.",
    way: ["인터넷", "*", "DMZ", "*", "내부 존"],
  };
  const vpn = {
    at: "인터넷과 내부 존 사이",
    link: "한쪽은 인터넷, 한쪽은 내부 존에 잇고, 규칙에 '재택 PC → 필요한 서버'만 넣으세요.",
    tip: "다중인증을 꼭 켜세요. 꺼져 있으면 훔친 계정 하나로 안쪽까지 들어와요.",
    way: ["재택 PC", "*", "내부 서버"],
  };
  const GATE = {
    fw: fire,
    ngfw: { ...fire, tip: "443은 암호화되어 있어 '암호화 풀어서 검사'를 켜야 공격이 보여요." },
    utm: { ...fire, tip: "작은 회사나 지점에 알맞아요. 443 안의 공격을 보려면 '암호화 풀어서 검사'를 켜세요." },
    waf: {
      at: "인터넷과 WEB 사이",
      link: FRONT,
      tip: "웹 공격만 막아요. 방화벽을 대신하지는 못해요.",
      way: ["인터넷", "방화벽", "*", "WEB"],
    },
    ips: {
      at: "인터넷과 WEB 사이 (보통 방화벽 옆)",
      link: FRONT,
      tip: "443은 암호화되어 있어 못 봐요. 같은 길에 SSL 복호화를 같이 넣으세요.",
      way: ["인터넷", "SSL 복호화", "*", "방화벽", "WEB"],
    },
    tls: {
      at: "IPS나 네트워크 DLP와 같은 길",
      link: "IPS나 DLP가 있는 선 바로 옆에 끼우세요.",
      tip: "혼자서는 아무것도 못 막아요. 암호를 풀어 다른 장비에 보여주는 역할이에요.",
      way: ["인터넷", "*", "IPS", "방화벽"],
    },
    ddos: {
      at: "인터넷 바로 앞 (가장 바깥)",
      link: "인터넷에 붙은 선을 누른 뒤 왼쪽에서 이 장비를 누르세요.",
      tip: "안쪽에 두면 앞의 방화벽이 먼저 막혀 버려요.",
      way: ["인터넷", "*", "라우터", "방화벽"],
    },
    cdn: {
      at: "인터넷과 WEB 사이 (가장 바깥)",
      link: "인터넷에 붙은 선에 끼우세요.",
      tip: "실제로는 회사 밖 통신사나 클라우드에 있는 서비스예요. WEB의 진짜 주소가 알려지면 건너뛸 수 있어요.",
      way: ["인터넷", "*", "방화벽", "WEB"],
    },
    swg: {
      at: "내부 존에서 인터넷으로 나가는 길",
      link: "안쪽에서 인터넷으로 나가는 선에 끼우세요.",
      tip: "들어오는 공격이 아니라 나가는 접속을 거르는 장비예요.",
      way: ["직원 PC", "방화벽", "*", "인터넷"],
    },
    ndlp: {
      at: "내부 존에서 인터넷으로 나가는 길",
      link: "안쪽에서 인터넷으로 나가는 선에 끼우고, 같은 길에 SSL 복호화도 넣으세요.",
      tip: "SSL 복호화가 없으면 443으로 나가는 내용은 못 봐요.",
      way: ["직원 PC", "*", "SSL 복호화", "인터넷"],
    },
    router: {
      at: "인터넷과 방화벽 사이 (회사 입구)",
      link: "인터넷 ─ 라우터 ─ 방화벽 순서로 이으세요.",
      tip: "길을 찾아 주는 장비라 기본으로는 아무것도 막지 않아요. 뒤에 방화벽이 꼭 있어야 해요.",
      way: ["인터넷", "*", "방화벽", "DMZ"],
    },
    l3: {
      at: "회사 안쪽, 내부 구역들 사이",
      link: "방화벽 안쪽에서 여러 내부 구역을 이으세요. 한 구역을 VLAN으로 나눴다면 그 구역에만 이어도 돼요.",
      tip: "규칙(ACL)이 없으면 모두 통과해요. DB 존 앞에는 방화벽을 두는 게 안전해요.",
      way: ["방화벽", "*", "내부 존"],
    },
    l2: {
      at: "한 구역 안",
      link: "이 연습기에서는 같은 구역의 장비끼리 이미 이어져 있어서 안 넣어도 돼요.",
      tip: "서로 다른 구역을 이으면 두 방 사이의 벽을 없앤 것과 같아요.",
      way: ["방화벽", "*", "같은 구역의 서버들"],
    },
    l4: {
      at: "방화벽과 WEB 사이",
      link: "방화벽 ─ L4 스위치 ─ DMZ로 잇고, 같은 구역에 WEB을 두 대 이상 두세요.",
      tip: "WEB이 한 대뿐이면 나눠 줄 곳이 없어요. '공연 예매' 예제에서 볼 수 있어요.",
      way: ["인터넷", "방화벽", "*", "WEB 1·2"],
    },
    ap: {
      at: "내부 존 (무선 구역)과 방화벽 사이",
      link: "'내부 존'을 하나 더 만들어 무선 구역으로 쓰고, 무선 구역 ─ 무선 AP ─ 방화벽으로 이으세요.",
      tip: "손님용 와이파이는 회사 서버로 가는 길을 막아 두세요.",
      way: ["노트북·휴대폰", "*", "방화벽", "내부 존"],
    },
    sdwan: {
      at: "본사와 지점의 입구",
      link: "인터넷과 방화벽 사이에 이으세요.",
      tip: "길을 잇는 장비라 뒤에 방화벽을 같이 두세요.",
      way: ["지점", "*", "방화벽", "내부 존"],
    },
    vpn,
    sslvpn: vpn,
    ztna: { ...vpn, tip: "구역 전체가 아니라 필요한 서버 하나씩만 열어 주는 게 핵심이에요." },
    bridge: {
      at: "서로 떼어 놓은 두 안쪽 구역 사이",
      link: "양쪽 구역에 선을 잇고, 규칙에 필요한 445(파일 전달)만 넣으세요.",
      tip: "두 구역을 잇는 다른 길이 남아 있으면 망을 나눈 의미가 없어요.",
      way: ["업무망", "*", "인터넷망"],
    },
  };
  const ZONE = {
    internet: ["고객, 해커, 재택 PC", "회사 서버는 여기에 두지 마세요. 다음 구역과는 방화벽을 사이에 두고 이으세요."],
    cloud: ["WEB, 클라우드에 둔 서버", "회사 안쪽 구역과는 방화벽이나 VPN으로 이으세요."],
    dmz: ["WEB, 리버스 프록시, 메일 서버", "양쪽에 방화벽을 두세요. 인터넷 쪽과 내부 존 쪽을 나눕니다."],
    internal: ["WAS, 파일 서버, 직원 PC, 관리용 장비", "인터넷과 바로 잇지 마세요. DMZ나 VPN을 거치게 합니다."],
    mgmt: [
      "서버 접근제어, 점프 서버, 관제, 백신 관리처럼 다른 장비를 관리하는 장비",
      "관리자만 들어오게 하고, 여기서 각 서버의 관리 포트로 가는 길만 여세요. 여기가 뚫리면 전부 위험해져요.",
    ],
    backup: [
      "백업 서버, 이중화 서버",
      "운영 서버와 떨어뜨리고, 자료를 받는 통신만 허용하세요. 랜섬웨어에 같이 당하지 않게 합니다.",
    ],
    office: [
      "직원 PC, 노트북, 복합기, 인터넷 전화",
      "PC, 손님용, 전화처럼 용도마다 VLAN을 나누면 좋아요. 서버로 가는 길은 방화벽을 거치게 하세요.",
    ],
    dev: ["개발 서버, 개발자 PC, 배포 서버", "운영 구역으로 가는 길은 막아 두고, 진짜 고객정보는 넣지 마세요."],
    partner: [
      "제휴사, 보험사, 카드사 같은 상대 회사의 장비",
      "VPN이나 방화벽으로 잇고, 연계 서버까지만 들어오게 하세요.",
    ],
    db: ["DB만", "내부 존과 방화벽으로 잇고, WAS에서 오는 3306만 허용하세요."],
  };

  const role = (s, id) => (s.zones.find((z) => z.id === id) || {}).role;
  /* 관리·백업·사무실·개발·대외연계 존의 판정. 장비 목록으로 한꺼번에 정한다 */
  const WATCH = ["ids", "ndr", "honey"],
    PCS = ["pc", "laptop", "vdi"],
    THEIRS = ["pc", "laptop", "vdi", "user", "web", "was", "db", "file", "nas", "apigw", "proxy", "relay"];
  const MORE = {
    mgmt: [
      [
        ["ad", "jump", "cicd", ...Object.keys(NODE).filter((k) => NODE[k].z.internal === mgmt.internal)],
        good("다른 장비를 관리하는 장비라 관리 존이 딱 맞아요."),
      ],
      [["sandbox", "backup", "dns", ...WATCH], ok("괜찮아요. 관리용 장비와 섞이는 게 걱정되면 VLAN을 나누세요.")],
      [PCS, ok("관리자가 쓰는 PC라면 괜찮아요. 일반 직원 PC는 사무실 존에 두세요.")],
      [["attacker"], ok("관리 존까지 들어온 위험한 상황이에요.")],
      [null, bad("관리 존에는 다른 장비를 관리하고 감시하는 장비만 두세요.")],
    ],
    backup: [
      [["backup", "standby"], good("운영 서버와 떨어져 있어 같이 당할 위험이 적어요.")],
      [["nas", "file", "log", "db", ...WATCH], ok("사본을 보관하는 용도라면 괜찮아요.")],
      [["attacker"], ok("백업까지 노리는 랜섬웨어 상황이에요.")],
      [null, bad("백업 존에는 백업과 이중화 장비만 두세요. 다른 장비가 늘면 백업으로 가는 길도 늘어요.")],
    ],
    office: [
      [
        ["pc", "laptop", "mobile", "vdi", "printer", "kiosk", "ipphone", "nac"],
        good("직원이 쓰는 기기가 모이는 자리예요."),
      ],
      [["cctv", "file", "nas", "edr", "wips", ...WATCH], ok("동작은 해요. 직원 PC와는 VLAN을 나누는 게 좋아요.")],
      [["attacker"], ok("누가 사무실에 노트북을 몰래 꽂은 상황이에요.")],
      [null, bad("직원 PC가 악성코드에 걸리면 바로 옆이라 위험해요. 서버 구역으로 옮기세요.")],
    ],
    dev: [
      [["dev", "cicd"], good("운영과 떨어진 자리라 좋아요.")],
      [
        [...PCS, "web", "was", "db", "proxy", "apigw", "file", "nas", "batch", "scan", ...WATCH],
        ok("개발용이라면 괜찮아요. 운영 장비는 여기에 두지 마세요."),
      ],
      [["attacker"], ok("개발망이 먼저 뚫린 상황이에요.")],
      [null, bad("개발 존은 관리가 느슨한 편이에요. 운영에 쓰는 장비는 다른 구역에 두세요.")],
    ],
    partner: [
      [THEIRS, ok("상대 회사의 장비를 나타낸다면 맞아요. 우리 장비라면 우리 구역으로 옮기세요.")],
      [["attacker"], ok("협력 회사가 먼저 뚫린 상황이에요. 실제로 자주 일어나요.")],
      [null, bad("여기는 상대 회사 구역이에요. 우리 장비는 우리 구역에 두세요.")],
    ],
  };
  const ruleOf = (kind, r) =>
    NODE[kind].z[r] || (MORE[r] && MORE[r].find(([l]) => !l || l.includes(kind))[1]) || bad(BAD[r] || "");
  const INNER = ["internal", "db", "mgmt", "backup", "office", "dev"];
  const levelOf = (n, r) => ruleOf(n.kind, r)[0];
  // 추천 구역 (그림에 표시할 곳)
  const zonesFor = (s, n) => s.zones.filter((z) => levelOf(n, z.role) === "good");

  /* 지금 놓은 자리 판정: { level: none|good|ok|bad, why } */
  function placeNode(s, n) {
    if (!n.zone) return { level: "none", why: "아직 구역 밖에 있어요. 구역 안으로 끌어다 놓으세요." };
    const r = role(s, n.zone),
      [level, why] = ruleOf(n.kind, r);
    const mates = s.nodes.filter((m) => m.zone === n.zone && m.id !== n.id),
      prod = mates.find((m) => ["was", "db"].includes(m.kind));
    if (level === "good" && n.kind === "dev" && prod)
      return { level: "ok", why: `운영 서버(${prod.name})와 같은 구역이에요. 개발용 구역을 따로 나누는 게 좋아요.` };
    const src = n.kind === "backup" && mates.find((m) => m.def.bak);
    if (level === "good" && src)
      return { level: "ok", why: `원본(${src.name})과 같은 구역이라 같이 당할 수 있어요. 구역을 나누는 게 좋아요.` };
    return { level, why };
  }

  // 두 구역을 잇는 길들 가운데 이 장비를 지나는 것 (꺼진 장비도 포함)
  const through = (s, g, from, to) => E.paths(s, from, to, true).filter((p) => p.some((h) => h.g.id === g.id));
  // 한 구역에만 이어져 있어도, 그 구역이 VLAN으로 나뉘어 있으면 제 역할을 한다
  const turning = (s, g) =>
    GW[g.kind].mode !== "pass" &&
    !GW[g.kind].vpn &&
    g.links.some((id) => new Set(s.nodes.filter((n) => n.zone === id).map((n) => E.vlanOf(s, n))).size > 1);
  function placeGw(s, g) {
    const res = (level, why) => ({ level, why }),
      zs = g.links.map((id) => s.zones.find((z) => z.id === id)).filter(Boolean),
      nets = s.zones.filter((z) => z.role === "internet"),
      inner = s.zones.filter((z) => z.role !== "internet"),
      net = facesNet(s, g),
      dbz = zs.find((z) => z.role === "db");
    if (!g.links.length) return res("none", "아직 선이 없어요. 파란 ＋를 끌어 이으세요.");
    if (g.links.length === 1 && turning(s, g)) return res("good", "같은 구역의 VLAN끼리 이어 주는 자리예요.");
    if (g.links.length === 1) return res("none", "한쪽만 이어져 있어요. 반대쪽도 이어야 통신이 지나갈 수 있어요.");
    if (g.kind === "l2")
      return new Set(zs.map((z) => z.id)).size > 1
        ? res(
            "bad",
            `${zs[0].name}과(와) ${zs[1].name} 사이의 벽을 없앤 셈이에요. 방화벽으로 바꾸는 게 좋아요.`.replace(
              `${zs[0].name}과(와)`,
              josa(zs[0].name, "과", "와"),
            ),
          )
        : res("good", "길을 막지 않고 이어 주는 자리예요.");
    if (g.kind === "bridge")
      return zs.some((z) => isNet(s, z.id))
        ? res("bad", "인터넷과 바로 이어져 있어요. 망연계는 안쪽 구역끼리 이을 때 써요.")
        : res("good", "떼어 놓은 두 구역 사이라 맞는 자리예요.");
    if (GW[g.kind].vpn) {
      if (!zs.some((z) => ["internet", "cloud", "partner", "dev"].includes(z.role)) && !net)
        return res("ok", "안쪽 구역끼리 이어져 있어요. VPN은 보통 인터넷과 회사 안쪽을 이을 때 써요.");
      return dbz
        ? res("bad", `밖에서 ${dbz.name}까지 바로 이어져요. 내부 존에 이으세요.`)
        : res("good", "밖에서 안쪽으로 들어오는 암호화된 입구 자리예요.");
    }
    if (["waf", "ips", "ddos", "cdn", "l4"].includes(g.kind)) {
      const webs = s.nodes.filter((n) => n.zone && ["web", "proxy", "apigw"].includes(n.kind) && !isNet(s, n.zone)),
        on = webs.filter((w) => nets.some((z) => through(s, g, z.id, w.zone).length));
      if (!webs.length) return res("ok", "지킬 WEB이 아직 없어요. DMZ에 WEB을 놓으세요.");
      if (!on.length) return res("bad", "인터넷에서 WEB으로 가는 길 위에 있지 않아요. 그 길의 선에 끼우세요.");
      const w = on[0],
        skip = nets.some((z) =>
          E.paths(s, z.id, w.zone, true).some((p) => !p.some((h) => h.g.id === g.id || GW[h.g.kind].vpn)),
        );
      if (skip) return res("ok", `맞는 길이지만, 이 장비를 안 거치고 ${w.name}에 가는 다른 길도 있어요.`);
      if (["ddos", "cdn"].includes(g.kind) && !zs.some((z) => isNet(s, z.id)))
        return res("ok", "동작은 하지만 인터넷에 바로 붙은 가장 바깥이 더 좋아요.");
      return res("good", `인터넷에서 ${josa(w.name, "으로", "로")} 가는 길 위라 맞는 자리예요.`);
    }
    if (g.kind === "tls") {
      const eyes = s.gws.filter((x) => ["ips", "ngfw", "utm", "ndlp"].includes(x.kind));
      const same = eyes.find((x) =>
        nets.some((a) => inner.some((b) => through(s, g, a.id, b.id).some((p) => p.some((h) => h.g.id === x.id)))),
      );
      return same
        ? res("good", `${josa(same.name, "과", "와")} 같은 길이라 암호를 풀어 보여줄 수 있어요.`)
        : res("bad", "같은 길에 IPS나 네트워크 DLP가 없어서 풀어 줘도 볼 장비가 없어요.");
    }
    if (["swg", "ndlp"].includes(g.kind)) {
      const from = inner.filter((z) => nets.some((x) => through(s, g, z.id, x.id).length));
      if (!from.length) return res("bad", "안쪽에서 인터넷으로 나가는 길 위에 있지 않아요. 그 길의 선에 끼우세요.");
      return from.some((z) => INNER.includes(z.role))
        ? res("good", "안쪽에서 인터넷으로 나가는 길 위라 맞는 자리예요.")
        : res("ok", "나가는 길은 맞지만 내부 존에서 나가는 길은 아니에요.");
    }
    // 아래는 길을 잇거나 가르는 장비: 방화벽, 라우터, L3, SD-WAN, 무선 AP
    const isFw = GW[g.kind].mode === "rule",
      touchNet = zs.some((z) => isNet(s, z.id)),
      room = zs.find((z) => INNER.includes(z.role));
    if (isFw)
      return zs.length && zs.every((z) => isNet(s, z.id)) && g.links.length === zs.length
        ? res("bad", "인터넷끼리만 이어져 있어요. 지킬 구역도 이으세요.")
        : res("good", net ? "밖과 안을 가르는 문 자리예요." : "안쪽 구역을 나누는 문 자리예요.");
    // 인터넷에서 안쪽까지 막아 주는 장비 없이 이어지는지
    const holds = (h) => GW[h.g.kind].mode === "rule" || h.g.rules.length > 0;
    if (nets.some((a) => inner.some((b) => through(s, g, a.id, b.id).some((p) => !p.some(holds)))))
      return res("bad", "인터넷과 안쪽 구역이 방화벽 없이 이어져 있어요. 사이에 방화벽을 넣으세요.");
    // 방화벽보다 바깥쪽인지
    const front = inner.some((b) =>
      nets.some((a) => through(s, g, a.id, b.id).some((p) => p.findIndex((h) => h.g.id === g.id) < p.findIndex(holds))),
    );
    if (dbz && g.kind !== "router") return res("ok", `${dbz.name} 앞에는 막아 주는 방화벽을 두는 게 더 안전해요.`);
    if (g.kind === "l3" || g.kind === "ap")
      return touchNet && !room
        ? res("ok", "회사 안쪽에서 쓰는 장비예요. 입구에는 보통 라우터나 방화벽을 둬요.")
        : res("good", "안쪽 구역을 잇는 자리예요.");
    return front
      ? res("good", "회사 입구에서 길을 찾아 주는 자리예요.")
      : res("ok", "안쪽에서도 쓸 수 있지만 보통은 인터넷 바로 뒤 입구에 둬요.");
  }

  /* 연결까지 다 됐는지: [할 일, 됐는지, 안 됐을 때 도움말] */
  function todo(s, o) {
    const out = [],
      add = (t, done, how = "") => out.push([t, !!done, how]),
      nodes = s.nodes.filter((n) => n.zone);
    if (s.gws.includes(o)) {
      const m = GW[o.kind];
      add("양쪽에 선 잇기", o.links.length > 1 || turning(s, o), "장비를 고르면 나오는 파란 ＋를 끌어 이으세요.");
      if (m.mode === "rule") {
        add(
          "허용 규칙 넣기",
          o.rules.some((r) => r.act === "allow"),
          "규칙이 비어 있으면 모두 막혀요.",
        );
        if (o.rules.length)
          add(
            "모두 열어 둔 규칙 없애기",
            !o.rules.some((r) => r.act === "allow" && r.src === "any" && r.dst === "any"),
            "출발과 도착이 둘 다 '전체(any)'인 규칙이 있어요. 꼭 필요한 통신만 남기세요.",
          );
      }
      if (m.vpn) add("다중인증 켜기", o.mfa, "아래 '추가 기능'에서 켜세요.");
      if (m.prot.includes("ips") && m.mode === "rule")
        add("암호화 풀어서 검사 켜기", o.tls, "아래 '추가 기능'에서 켜세요.");
      if (o.kind === "ips" || o.kind === "ndlp")
        add(
          "같은 길에 SSL 복호화 두기",
          s.gws.some((x) => x.kind === "tls" && placeGw(s, x).level === "good") ||
            s.gws.some((x) => x.tls && x.links.length > 1),
          "없으면 443 안의 내용을 못 봐요.",
        );
      if (o.kind === "l4") {
        const n = Math.max(
          0,
          ...s.zones
            .filter((z) => o.links.includes(z.id))
            .map((z) => nodes.filter((w) => w.kind === "web" && w.zone === z.id).length),
        );
        add("이어진 구역에 WEB 두 대 두기", n > 1, "한 대가 꺼졌을 때 대신할 WEB이 필요해요.");
      }
      return out;
    }
    if (s.zones.includes(o)) {
      if (s.zones.length > 1)
        add(
          "다른 구역과 이어 줄 장비",
          s.gws.some((g) => g.links.includes(o.id)),
          "방화벽을 놓고 이 구역에 선을 이으세요.",
        );
      return out;
    }
    const k = o.kind,
      next = o.up && find(s, o.up.id),
      asked = s.nodes.filter((n) => E.uses(n, o)),
      on = (key, kinds) => s.nodes.some((n) => n.id !== o.id && n.def[key] && (!kinds || kinds(n)));
    add("구역 안에 놓기", o.zone, "구역 안으로 끌어다 놓으세요.");
    if (KINDS[k].fwd && (next || nodes.some((n) => ["was", "db"].includes(n.kind) && n.id !== o.id))) {
      const r = next && reach(s, o.id, next.id, o.up.port);
      add(
        next ? `${next.name} ${o.up.port}번으로 가는 길 열기` : "요청을 넘길 다음 서버 고르기",
        r && r.ok,
        next ? `지금은 막혀 있어요: ${r.why}` : "아래 '요청을 넘길 다음 서버'에서 고르세요.",
      );
    }
    if (k === "web") {
      const u = nodes.find((n) => n.kind === "user"),
        port = o.ports.includes(443) ? 443 : o.ports.find((p) => p === 80 || p === 8080) || 443,
        r = u && reach(s, u.id, o.id, port);
      if (u) add(`사용자가 ${port}번으로 들어올 길 열기`, r.ok, `지금은 막혀 있어요: ${r.why}`);
    }
    if (["proxy", "apigw", "was", "db"].includes(k))
      add(
        "앞 서버가 여기로 요청 넘기기",
        asked.length,
        k === "db" ? "WAS를 눌러 다음 서버로 고르세요." : "앞에 있는 서버를 눌러 다음 서버로 고르세요.",
      );
    const srv = (n) => !is(n, "pc") && n.kind !== "db" && !KINDS[n.kind].mg;
    if (k === "pam") {
      add("서버에서 '접근제어로만 관리 접속' 켜기", on("gate", srv), "지킬 서버를 눌러 '보호 설정'에서 켜세요.");
      add(
        "서버의 관리 포트로 가는 길 열기",
        s.nodes.some(
          (n) => n.def.gate && srv(n) && n.ports.some((p) => E.ADMIN.includes(p) && reach(s, o.id, n.id, p).ok),
        ),
        "방화벽에 '이 장비 → 서버 22' 같은 규칙을 넣으세요.",
      );
    }
    if (k === "dbac") {
      add(
        "DB에서 'DB 접근제어로만 접속' 켜기",
        on("gate", (n) => n.kind === "db"),
        "DB를 눌러 '보호 설정'에서 켜세요.",
      );
      add(
        "DB 3306번으로 가는 길 열기",
        s.nodes.some((n) => n.kind === "db" && reach(s, o.id, n.id, 3306).ok),
        "방화벽에 '이 장비 → DB 3306' 규칙을 넣으세요.",
      );
    }
    if (k === "otp") add("서버에서 '관리 접속에 2차 인증' 켜기", on("otp"), "지킬 서버를 눌러 '보호 설정'에서 켜세요.");
    if (k === "edr") add("PC나 서버에서 'EDR 설치' 켜기", on("edr"), "지킬 장비를 눌러 '보호 설정'에서 켜세요.");
    if (k === "kms") add("DB에서 'DB 암호화' 켜기", on("enc"), "DB를 눌러 '보호 설정'에서 켜세요.");
    if (k === "backup") add("서버에서 '백업 받기' 켜기", on("bak"), "지킬 서버를 눌러 '보호 설정'에서 켜세요.");
    if (k === "siem")
      add(
        "로그를 보내는 장비 두기",
        [...s.nodes, ...s.gws].some((x) => x.log),
        "방화벽이나 서버를 눌러 '로그를 관제로 보내기'를 켜세요.",
      );
    if (k === "nac")
      add(
        "지킬 PC와 같은 구역에 두기",
        o.zone && nodes.some((n) => is(n, "pc") && n.zone === o.zone),
        "NAC는 놓인 구역만 지켜요.",
      );
    if (["honey", "ids", "ndr"].includes(k))
      add(
        "지켜볼 서버와 같은 구역에 두기",
        o.zone && nodes.some((n) => !KINDS[n.kind].mg && !["user", "attacker"].includes(n.kind) && n.zone === o.zone),
        "이 연습기에서는 놓인 구역에서 일어난 침입만 알려줘요.",
      );
    return out;
  }

  const of = (kind) => NODE[kind] || GATE[kind];
  const place = (s, o) => (s.gws.includes(o) ? placeGw(s, o) : s.nodes.includes(o) ? placeNode(s, o) : null);
  // 그림 전체 점검: 옮기거나 이어야 할 장비만 (bad를 먼저)
  const review = (s) =>
    [...s.nodes, ...s.gws]
      .map((o) => ({ id: o.id, name: o.name, ...place(s, o) }))
      .filter((x) => x.level !== "good")
      .sort((a, b) => ["bad", "none", "ok"].indexOf(a.level) - ["bad", "none", "ok"].indexOf(b.level));
  return { NODE, GATE, ZONE, of, place, todo, review, zonesFor };
})();
if (typeof module !== "undefined") module.exports = Guide;
