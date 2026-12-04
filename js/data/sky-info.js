/*
  "지금 우리 하늘" 지도에서 쓰는 한글 이름표
  - airlines: 무선 호출부호 앞 3글자 → 항공사. 여기에 없는 호출부호의 비행기는 지도에 나오지 않아요.
              항공사 이름이 바뀌거나 합쳐지면 이 표만 고치면 돼요.
  - types   : 기종 코드 → [한글 이름, 기종 묶음(사진 고를 때 씀), 크기(m)]
  - airports: 공항 코드(ICAO) → 한글 이름
*/
window.SKY_INFO = {
  airlines: {
    // color: 지도 색, edge: 밝은 색일 때 두르는 진한 테두리
    // photos: 기종 묶음 → 사진 ("@a380" = 이 페이지의 비행기 사진, 나머지 = images/liveries/○○.webp)
    // main: 같은 기종 사진이 없을 때 보여 줄 그 항공사 사진 (도장이 맞는 것이 기종보다 중요)
    KAL: { name: "대한항공", code: "KE", color: "#6fcdf5", edge: "#0b4a72", main: "@a330",
      photos: { a220: "@a220", a321: "kal_a321", a330: "@a330", a380: "@a380", b737: "kal_b737", b747: "kal_b747", b777: "@b777", b787: "kal_b787" } },
    AAR: { name: "아시아나항공", code: "OZ", color: "#cfa97c", edge: "#5a3d1f", main: "@a321",
      photos: { a321: "@a321", a330: "aar_a330", a350: "@a350", a380: "aar_a380", b767: "@b767", b777: "aar_b777" } },
    JJA: { name: "제주항공", code: "7C", color: "#fb8c00", main: "@b737", photos: { b737: "@b737" } },
    JNA: { name: "진에어", code: "LJ", color: "#b4e61e", edge: "#3d5200", main: "jna_b737", photos: { b737: "jna_b737" } },
    TWB: { name: "트리니티항공(티웨이)", code: "TW", color: "#e53935", main: "twb_b737", photos: { b737: "twb_b737" } },
    ABL: { name: "에어부산", code: "BX", color: "#1a237e", main: "abl_a321", photos: { a321: "abl_a321" } },
    ASV: { name: "에어서울", code: "RS", color: "#2e7d32", main: "asv_a321", photos: { a321: "asv_a321" } },
    ESR: { name: "이스타항공", code: "ZE", color: "#f06292", main: "esr_b737", photos: { b737: "esr_b737" } },
    EOK: { name: "에어로케이", code: "RF", color: "#212121", main: "eok_a320", photos: { a320: "eok_a320" } },
    APZ: { name: "에어프레미아", code: "YP", color: "#8e24aa", main: "apz_b787", photos: { b787: "apz_b787" } },
    // standIn: 자기 사진이 없어 다른 항공사 사진을 대신 쓰는 경우 (화면에도 그렇게 적음)
    PTA: { name: "파라타항공", code: "WE", color: "#fdd835", edge: "#6d5200", main: "abl_a321", standIn: "에어부산" },
    AIH: { name: "에어제타(화물)", code: "KJ", color: "#90a4ae", edge: "#37474f", main: "aih_b747", photos: { b747: "aih_b747" } },
  },

  // [한글 이름, 기종 묶음, 크기(m) = 길이와 날개폭의 평균 → 지도 위 비행기 크기]
  types: {
    B737: ["보잉 737-700", "b737", 35], B738: ["보잉 737-800", "b737", 38], B739: ["보잉 737-900", "b737", 39],
    B38M: ["보잉 737 맥스 8", "b737", 38], B39M: ["보잉 737 맥스 9", "b737", 39],
    B744: ["보잉 747-400", "b747", 68], B748: ["보잉 747-8", "b747", 72],
    B752: ["보잉 757", "b757", 43], B763: ["보잉 767", "b767", 51],
    B772: ["보잉 777-200", "b777", 62], B77L: ["보잉 777", "b777", 64], B773: ["보잉 777-300", "b777", 67],
    B77W: ["보잉 777-300ER", "b777", 69], B779: ["보잉 777-9", "b777", 74],
    B788: ["보잉 787-8", "b787", 58], B789: ["보잉 787-9", "b787", 61], B78X: ["보잉 787-10", "b787", 64],
    A319: ["에어버스 A319", "a320", 35], A320: ["에어버스 A320", "a320", 37], A20N: ["에어버스 A320neo", "a320", 37],
    A321: ["에어버스 A321", "a321", 40], A21N: ["에어버스 A321neo", "a321", 40],
    A332: ["에어버스 A330-200", "a330", 60], A333: ["에어버스 A330-300", "a330", 62], A339: ["에어버스 A330-900", "a330", 64],
    A343: ["에어버스 A340", "a340", 62],
    A359: ["에어버스 A350-900", "a350", 66], A35K: ["에어버스 A350-1000", "a350", 69],
    A388: ["에어버스 A380", "a380", 76],
    BCS1: ["에어버스 A220-100", "a220", 35], BCS3: ["에어버스 A220-300", "a220", 37],
    E190: ["엠브라에르 E190", "e195", 32], E195: ["엠브라에르 E195", "e195", 34],
    E290: ["엠브라에르 E190-E2", "e195", 35], E295: ["엠브라에르 E195-E2", "e195", 38],
    AT75: ["ATR 72", "atr72", 27], AT76: ["ATR 72", "atr72", 27], DH8D: ["대시 8 Q400", "q400", 31],
  },

  airports: {
    // 대한민국
    RKSI: "인천", RKSS: "서울(김포)", RKPC: "제주", RKPK: "부산(김해)", RKTU: "청주", RKTN: "대구",
    RKJJ: "광주", RKJB: "무안", RKJY: "여수", RKPU: "울산", RKTH: "포항·경주", RKPS: "사천", RKJK: "군산",
    RKNY: "양양", RKNW: "원주", RKSM: "성남(서울공항)", RKSO: "오산",
    // 일본
    RJAA: "도쿄(나리타)", RJTT: "도쿄(하네다)", RJBB: "오사카(간사이)", RJBE: "고베", RJFF: "후쿠오카",
    RJCC: "삿포로", RJGG: "나고야", ROAH: "오키나와", RJOA: "히로시마", RJNS: "시즈오카", RJNT: "도야마",
    RJOT: "다카마쓰", RJOM: "마쓰야마", RJFK: "가고시마", RJFR: "기타큐슈", RJFT: "구마모토",
    RJEC: "아사히카와", RJFU: "나가사키", RJSN: "니가타", RORS: "미야코(시모지시마)", RJOH: "요나고",
    RJAH: "이바라키", RJFO: "오이타", RJOB: "오카야마", RJSA: "아오모리", RJSS: "센다이", RJCB: "오비히로",
    RJCH: "하코다테", ROIG: "이시가키", RJNK: "고마쓰", RJFS: "사가", RJDC: "우베", RJSF: "후쿠시마",
    RJFM: "미야자키", RJSI: "하나마키", RJOS: "도쿠시마", RJBD: "시라하마",
    // 중국·홍콩·마카오·대만·몽골
    ZSPD: "상하이(푸둥)", ZSSS: "상하이(훙차오)", ZBAA: "베이징(서우두)", ZBAD: "베이징(다싱)", ZSQD: "칭다오",
    ZGGG: "광저우", ZSYT: "옌타이", ZGDY: "장자제", ZYYJ: "옌지", ZGHA: "창사", ZGKL: "구이린", ZLXY: "시안",
    ZBTJ: "톈진", ZSTX: "황산", ZHCC: "정저우", ZGSZ: "선전", ZYTL: "다롄", ZJSY: "싼야", ZYTX: "선양",
    ZSWH: "웨이하이", ZYCC: "창춘", ZHYC: "이창", ZSAM: "샤먼", ZHHH: "우한", ZSHC: "항저우", ZUCK: "충칭",
    ZJHK: "하이커우", ZSOF: "허페이", ZUTF: "청두(톈푸)", ZUUU: "청두(솽류)", ZSNJ: "난징", ZPPP: "쿤밍",
    ZSJN: "지난", ZSYN: "옌청", ZYHB: "하얼빈", ZBYN: "타이위안", ZUGY: "구이양", ZBSJ: "스자좡",
    ZYJM: "자무쓰", ZLIC: "인촨", ZSCN: "난창", ZPLJ: "리장", ZSXZ: "쉬저우", ZJQH: "충하이", ZBDT: "다퉁",
    ZSNT: "난퉁", ZSNB: "닝보", ZYMD: "무단장", ZSFZ: "푸저우", ZSWZ: "원저우", ZHEC: "어저우",
    ZYQQ: "치치하얼", ZGNN: "난닝",
    VHHH: "홍콩", VMMC: "마카오", RCTP: "타이베이(타오위안)", RCSS: "타이베이(쑹산)", RCKH: "가오슝",
    RCMQ: "타이중", RCYU: "화롄", RCNN: "타이난", ZMCK: "울란바토르",
    // 동남아시아
    VVNB: "하노이", VVDN: "다낭", VVCR: "나트랑", VVTS: "호찌민", VVPQ: "푸꾸옥", VVDL: "달랏", VVVD: "번돈",
    VTBS: "방콕(수완나품)", VTBD: "방콕(돈므앙)", VTCC: "치앙마이", VTSP: "푸껫", VTBU: "파타야",
    VLVT: "비엔티안", VDSR: "씨엠립", VDSA: "씨엠립", VDTI: "프놈펜", VDPP: "프놈펜", VYYY: "양곤",
    WSSS: "싱가포르", WMKK: "쿠알라룸푸르", WMKP: "페낭", WMKJ: "조호르바루", WBKK: "코타키나발루",
    WBSB: "브루나이", WADD: "발리", WIII: "자카르타", WIDD: "바탐", WAMM: "마나도",
    RPLL: "마닐라", RPVM: "세부", RPLC: "클라크", RPVT: "보홀", RPVK: "칼리보(보라카이)", RPVP: "푸에르토프린세사",
    // 남아시아·중앙아시아·러시아
    VIDP: "델리", VOMM: "첸나이", VOBL: "벵갈루루", VCBI: "콜롬보", VGHS: "다카", VNKT: "카트만두", VRMM: "말레",
    UTSA: "나보이", UTTT: "타슈켄트", UAAA: "알마티", UACC: "아스타나", UASK: "외스케멘", UCFM: "비슈케크",
    UBBB: "바쿠", UHWW: "블라디보스토크", UUEE: "모스크바", UUDD: "모스크바", UUWW: "모스크바",
    ULLI: "상트페테르부르크", UIII: "이르쿠츠크", UHHH: "하바롭스크", UHSS: "유즈노사할린스크",
    // 중동·아프리카
    OMDB: "두바이", OERK: "리야드", OKKK: "쿠웨이트", LLBG: "텔아비브", HECA: "카이로", HAAB: "아디스아바바",
    HKJK: "나이로비", HSSJ: "주바",
    // 유럽
    LTFM: "이스탄불", LTAC: "앙카라", EDDF: "프랑크푸르트", EDDM: "뮌헨", LOWW: "빈", LIMC: "밀라노",
    LIRF: "로마", LIPZ: "베네치아", EBBR: "브뤼셀", EHAM: "암스테르담", LFPG: "파리", LFSB: "바젤",
    LFML: "마르세유", EGLL: "런던(히스로)", EGSS: "런던(스탠스테드)", EGKK: "런던(개트윅)", EIDW: "더블린",
    LEBL: "바르셀로나", LEMD: "마드리드", LEZG: "사라고사", LPPT: "리스본", ENGM: "오슬로", ESSA: "스톡홀름",
    ESGG: "예테보리", EKCH: "코펜하겐", LSZH: "취리히", LKPR: "프라하", LHBP: "부다페스트", LDZA: "자그레브",
    LGAV: "아테네", LGSA: "하니아",
    // 아메리카
    PANC: "앵커리지", KLAX: "로스앤젤레스", KORD: "시카고", KJFK: "뉴욕", KEWR: "뉴어크", KATL: "애틀랜타",
    KSEA: "시애틀", KSFO: "샌프란시스코", KDFW: "댈러스", KMIA: "마이애미", KLCK: "콜럼버스",
    KLAS: "라스베이거스", KPDX: "포틀랜드", KIAD: "워싱턴", KIAH: "휴스턴", KBOS: "보스턴", KVCV: "빅터빌",
    KMCI: "캔자스시티", KRIV: "리버사이드", KRFD: "록퍼드", PHNL: "하와이(호놀룰루)",
    CYYZ: "토론토", CYVR: "밴쿠버", CYHZ: "핼리팩스", CYYC: "캘거리", CYQB: "퀘벡", CYWG: "위니펙",
    MMGL: "과달라하라", SBKP: "캄피나스", SBGR: "상파울루", SPJC: "리마", SCEL: "산티아고",
    // 태평양
    PGUM: "괌", PGSN: "사이판", PTRO: "팔라우", YSSY: "시드니", YBBN: "브리즈번", YMML: "멜버른", YBCS: "케언스",
    NZAA: "오클랜드", NZCH: "크라이스트처치", NFFN: "난디",
  },
};
