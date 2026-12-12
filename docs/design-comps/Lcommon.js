window.preview=(url,s,clipH)=>`<div class="pv" style="width:${390*s}px;height:${clipH*s}px"><iframe src="${url}" style="transform:scale(${s})" title="첫 화면 미리보기"></iframe></div>`;
window.head=(title)=>{document.getElementById('st').outerHTML=STATUS();document.getElementById('back').insertAdjacentHTML('afterbegin',icon('chevron-left',24,2.4));
  document.querySelectorAll('.chev').forEach(e=>e.innerHTML=icon('chevron-right',18,2.2));};
