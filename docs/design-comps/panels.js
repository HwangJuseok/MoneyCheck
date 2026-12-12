// 상단 색상 프리셋. 밝은 화면(L)과 어두운 화면(D) 짝. 앱 테마와 따로 고른다.
// bg 패널, fg 숫자·제목, sec 라벨, btn 아이콘 버튼 바탕, track/fill 예산 막대, warn 예산 초과
window.PANELS = {
  basic:  { name:'기본',   L:{bg:'#FFFFFF',fg:'#1E2229',sec:'#5D6472',btn:'#F1F2F4',track:'#E6E8EC',fill:'#1E2229',warn:'#D63A43'},
                           D:{bg:'#282C33',fg:'#ECEEF2',sec:'#A4ABB7',btn:'#353A42',track:'#3A3F48',fill:'#C9CED8',warn:'#FF6B70'} },
  sky:    { name:'하늘',   L:{bg:'#DCEAFE',fg:'#0F2347',sec:'#3E4F6E',btn:'rgba(255,255,255,.7)',track:'#BFD3F2',fill:'#0F2347',warn:'#C0263A'},
                           D:{bg:'#22344F',fg:'#E7EFFD',sec:'#AFC1DF',btn:'rgba(255,255,255,.10)',track:'rgba(255,255,255,.16)',fill:'#E7EFFD',warn:'#FFD25E'} },
  cobalt: { name:'코발트', L:{bg:'#1360E2',cap:'rgba(0,0,0,.16)',fg:'#FFFFFF',sec:'#E8EFFD',btn:'rgba(255,255,255,.14)',track:'rgba(255,255,255,.26)',fill:'#FFFFFF',warn:'#FFD25E'},
                           D:{bg:'#0F3C93',fg:'#FFFFFF',sec:'#D6E2FA',btn:'rgba(255,255,255,.12)',track:'rgba(255,255,255,.2)',fill:'#FFFFFF',warn:'#FFD25E'} },
  navy:   { name:'남색',   L:{bg:'#1F2D52',cap:'rgba(0,0,0,.16)',fg:'#FFFFFF',sec:'#C9D3EA',btn:'rgba(255,255,255,.12)',track:'rgba(255,255,255,.2)',fill:'#FFFFFF',warn:'#FFD25E'},
                           D:{bg:'#141C33',fg:'#FFFFFF',sec:'#B4C0DC',btn:'rgba(255,255,255,.10)',track:'rgba(255,255,255,.18)',fill:'#FFFFFF',warn:'#FFD25E'} },
  green:  { name:'초록',   L:{bg:'#1F6B50',cap:'rgba(0,0,0,.16)',fg:'#FFFFFF',sec:'#D5EDE3',btn:'rgba(255,255,255,.14)',track:'rgba(255,255,255,.24)',fill:'#FFFFFF',warn:'#FFD25E'},
                           D:{bg:'#154634',fg:'#FFFFFF',sec:'#BFDCCF',btn:'rgba(255,255,255,.10)',track:'rgba(255,255,255,.18)',fill:'#FFFFFF',warn:'#FFD25E'} },
  pink:   { name:'분홍',   L:{bg:'#B83A67',cap:'rgba(0,0,0,.16)',fg:'#FFFFFF',sec:'#FFEBF2',btn:'rgba(255,255,255,.14)',track:'rgba(255,255,255,.26)',fill:'#FFFFFF',warn:'#FFD25E'},
                           D:{bg:'#6E2440',fg:'#FFFFFF',sec:'#F5C9D8',btn:'rgba(255,255,255,.10)',track:'rgba(255,255,255,.2)',fill:'#FFFFFF',warn:'#FFD25E'} },
};
window.applyPanel = (el, key, dark) => {
  const p = { cap: PANELS[key][dark ? 'D' : 'L'].btn, ...PANELS[key][dark ? 'D' : 'L'] };
  for (const [k, v] of Object.entries(p)) el.style.setProperty('--p-' + k, v);
};
window.ALERT = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>';
// 예산 막대. 초과하면 100% 지점에 틈을 두고 넘친 만큼을 빗금으로 잇는다.
window.budgetHTML = (over) => over
  ? `<div class="line"><b>${ALERT}예산보다 <span class="fu">150,000</span>원 더 썼어요</b><span>예산 <span class="fu">115%</span> 사용</span></div>
     <div class="bar" role="img" aria-label="예산 115% 사용"><i class="f" style="width:${100/1.15}%"></i><i class="o" style="flex:1"></i></div>`
  : `<div class="line"><b>남은 예산 <span class="fu">31,750</span>원</b><span>예산 <span class="fu">97%</span> 사용</span></div>
     <div class="bar" role="img" aria-label="예산 97% 사용"><i class="f" style="width:97%"></i></div>`;
