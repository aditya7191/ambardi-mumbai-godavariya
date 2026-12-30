/* Public, read-only Bhayu List. Uses only the public member-list endpoint. */
window.BhayuList = (function () {
  const MONTHS = ['2026-03','2026-04','2026-05','2026-06','2026-07','2026-08','2026-09'];
  const MONTH_EN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const MONTH_GU = ['જાન્યુ','ફેબ્રુ','માર્ચ','એપ્રિલ','મે','જૂન','જુલાઈ','ઑગસ્ટ','સપ્ટે','ઑક્ટો','નવે','ડિસે'];
  let members = [];
  let group = 'Mumbai';
  let search = '';
  let area = '';
  let seq = 0;

  const l = (en, gu) => App.state.lang === 'gu' ? gu : en;
  const e = v => App.esc(v);
  const money = v => App.fmtInr(v);
  const groupOf = m => (m.group === 'Mumbai' || m.group === 'Ambardi gaam') ? m.group : '';
  function groupName(g, english) {
    if (g === 'Mumbai') return english ? 'Mumbai' : l('Mumbai','મુંબઈ');
    if (g === 'Ambardi gaam') return english ? 'Ambardi gaam' : l('Ambardi gaam','અંબારડી ગામ');
    return english ? 'Other members' : l('Other members','અન્ય સભ્યો');
  }
  function groups() {
    const out = ['Mumbai','Ambardi gaam'];
    if (members.some(m => groupOf(m) === '')) out.push('');
    return out;
  }
  function monthName(m, full) {
    const i = Number(m.slice(5,7))-1;
    if (full && m) return ['January','February','March','April','May','June','July','August','September','October','November','December'][i] + ' ' + m.slice(0,4);
    return (App.state.lang === 'gu' ? MONTH_GU[i] : MONTH_EN[i]);
  }
  function filtered(allGroups) {
    const q = search.trim().toLowerCase();
    return members.filter(m => (allGroups || groupOf(m) === group) &&
      (!area || m.area.trim().toLowerCase() === area.toLowerCase()) &&
      (!q || (m.name + ' ' + m.area).toLowerCase().includes(q)));
  }
  function other(m) {
    return Object.keys(m.months || {}).filter(k => !MONTHS.includes(k)).reduce((s,k) => s + Number(m.months[k] || 0),0);
  }
  function total(list) {
    const t = {count:list.length, pledge:0, paid:0, pending:0, other:0, months:{}};
    MONTHS.forEach(m => t.months[m]=0);
    list.forEach(m => {
      t.pledge += Number(m.pledge)||0;
      t.paid += Number(m.paid)||0;
      t.pending += Number(m.pending)||0;
      t.other += other(m);
      MONTHS.forEach(k => t.months[k] += Number(m.months[k])||0);
    });
    return t;
  }
  function monthCell(v) {
    return v > 0 ? '✓ ' + v.toLocaleString('en-IN') : '–';
  }
  function miniMonths(m) {
    const out = MONTHS.map(k => {
      const v = Number(m.months[k]) || 0;
      return '<div class="bl-month' + (v>0?' paid':'') + '"><span>' + e(monthName(k)) + '</span><strong>' + e(monthCell(v)) + '</strong></div>';
    }).join('');
    return out;
  }
  function card(m) {
    return '<article class="bl-card"><div class="bl-card-head"><h3>' + e(m.name) + '</h3><span>' + e(m.area) + '</span></div>' +
      '<div class="bl-amounts' + (m.pledge>0?'':' no-pledge') + '">' +
      (m.pledge>0 ? '<div><span>' + e(l('Pledge','સંકલ્પ રકમ')) + '</span><strong>' + e(money(m.pledge)) + '</strong></div>' : '') +
      '<div><span>' + e(l('Total paid','કુલ ચૂકવેલ')) + '</span><strong class="bl-green">' + e(money(m.paid)) + '</strong></div>' +
      '<div><span>' + e(l('Pending','બાકી')) + '</span><strong class="' + (m.pending>0?'bl-warn':'') + '">' + e(money(m.pending)) + '</strong></div></div>' +
      '<div class="bl-month-title">' + e(l('Monthly payments · March–September 2026 (₹)','માસિક ચુકવણી · માર્ચ–સપ્ટેમ્બર ૨૦૨૬ (₹)')) + '</div>' +
      '<div class="bl-months">' + miniMonths(m) + '</div>' +
      (other(m)>0 ? '<div class="text-muted mt-2">' + e(l('Other payments: ','અન્ય ચુકવણી: ') + money(other(m))) + '</div>' : '') +
      '</article>';
  }
  function summaryRow(label,list,cls) {
    const t=total(list);
    return '<tr class="' + cls + '"><th scope="row" class="bl-sticky">' + e(label) + ' <small>(' + t.count + ')</small></th><td></td>' +
      '<td>' + e(money(t.pledge)) + '</td><td>' + e(money(t.paid)) + '</td><td>' + e(money(t.pending)) + '</td>' +
      MONTHS.map(k=>'<td>' + e(monthCell(t.months[k])) + '</td>').join('') + '<td>' + e(monthCell(t.other)) + '</td></tr>';
  }
  function summaryCard(label,list,overall) {
    const t=total(list);
    return '<div class="bl-summary' + (overall?' overall':'') + '"><div class="bl-summary-title"><strong>' + e(label) + '</strong><span>' + t.count + ' ' + e(l('members','સભ્યો')) + '</span></div>' +
      '<div class="bl-amounts"><div><span>' + e(l('Pledge','સંકલ્પ રકમ')) + '</span><strong>' + e(money(t.pledge)) + '</strong></div>' +
      '<div><span>' + e(l('Total paid','કુલ ચૂકવેલ')) + '</span><strong>' + e(money(t.paid)) + '</strong></div>' +
      '<div><span>' + e(l('Pending','બાકી')) + '</span><strong>' + e(money(t.pending)) + '</strong></div></div>' +
      '<details><summary>' + e(l('Monthly totals 2026 (₹)','માસિક કુલ રકમ ૨૦૨૬ (₹)')) + '</summary><div class="bl-months">' + miniMonths(t) + '</div>' +
      (t.other>0?'<div class="mt-2">' + e(l('Other payments: ','અન્ય ચુકવણી: ')+money(t.other)) + '</div>':'') + '</details></div>';
  }
  function areaOptions() {
    const map=new Map();
    members.filter(m=>groupOf(m)===group).forEach(m=>{
      const a=(m.area||'').trim();
      if(a && !map.has(a.toLowerCase())) map.set(a.toLowerCase(),a);
    });
    return Array.from(map.values()).sort((a,b)=>a.localeCompare(b));
  }
  function update() {
    const results=document.getElementById('bl-results');
    if(!results) return;
    const list=filtered(false);
    const all=filtered(true);
    const tabs=document.getElementById('bl-tabs');
    if(tabs) tabs.innerHTML=groups().map(g=>
      '<button type="button" role="tab" aria-selected="' + (g===group) + '" class="bl-tab' + (g===group?' active':'') + '" data-group="' + e(g) + '">' +
      e(groupName(g)) + ' <span>(' + all.filter(m=>groupOf(m)===g).length + ')</span></button>').join('');

    const isFiltered=!!(search.trim()||area);
    const overall=l('Overall total','સર્વ કુલ');
    let html='<div class="bl-cards">' + (list.length?list.map(card).join(''):'<div class="card bl-empty">' + e(l('No members found.','કોઈ સભ્ય મળ્યા નથી.')) + '</div>') + '</div>';
    const showOther=members.some(m=>other(m)>0);
    html+='<div class="card bl-table-wrap"><table class="data-table bl-table"><thead><tr>' +
      '<th class="bl-sticky">' + e(l('Name','નામ')) + '</th><th>' + e(l('Area','વિસ્તાર')) + '</th><th>' + e(l('Pledge','સંકલ્પ રકમ')) + '</th><th>' + e(l('Total paid','કુલ ચૂકવેલ')) + '</th><th>' + e(l('Pending','બાકી')) + '</th>' +
      MONTHS.map(k=>'<th>' + e(monthName(k)) + ' 2026</th>').join('') + (showOther?'<th>' + e(l('Other','અન્ય')) + '</th>':'') + '</tr></thead><tbody>' +
      (list.length?list.map(m=>'<tr><th scope="row" class="bl-sticky bl-name">' + e(m.name) + '</th><td>' + e(m.area) + '</td><td>' + (m.pledge>0?e(money(m.pledge)):'–') + '</td><td class="bl-green"><strong>' + e(money(m.paid)) + '</strong></td><td>' + e(money(m.pending)) + '</td>' +
        MONTHS.map(k=>{const v=Number(m.months[k])||0;return '<td class="' + (v>0?'bl-paid':'') + '">' + e(v>0?'✓ '+money(v):'–') + '</td>';}).join('') +
        (showOther?'<td>' + e(other(m)>0?'✓ '+money(other(m)):'–') + '</td>':'') + '</tr>').join(''):
        '<tr><td colspan="' + (12+(showOther?1:0)) + '" class="bl-empty">' + e(l('No members found.','કોઈ સભ્ય મળ્યા નથી.')) + '</td></tr>') +
      '</tbody><tfoot>' + groups().map(g=>summaryRow(groupName(g)+' — '+l('Total','કુલ'),all.filter(m=>groupOf(m)===g),'')).join('') +
      summaryRow(overall,all,'bl-overall') + '</tfoot></table></div>';
    html += '<h3 class="bl-summary-heading bl-mobile-only">' + e(isFiltered?l('Totals for current search / filter','વર્તમાન શોધ / ફિલ્ટરની કુલ રકમ'):l('Totals','કુલ રકમ')) + '</h3><div class="bl-summaries bl-mobile-only">' +
      groups().map(g=>summaryCard(groupName(g)+' — '+l('Total','કુલ'),all.filter(m=>groupOf(m)===g),false)).join('') +
      summaryCard(overall,all,true) + '</div>';
    results.innerHTML=html;
    if(!showOther) {
      // Hide the unused extra column in desktop totals to keep the columns aligned.
      results.querySelectorAll('.bl-table tfoot tr').forEach(tr=>tr.lastElementChild.remove());
    }
    const overview=document.getElementById('bl-overview');
    if(overview) {
      const t=total(members);
      overview.innerHTML='<div><span>' + e(l('All Bhayu','બધા ભાયુ')) + '</span><strong>' + t.count + '</strong></div><div><span>' + e(l('Total paid','કુલ ચૂકવેલ')) + '</span><strong>' + e(money(t.paid)) + '</strong></div><div><span>' + e(l('Pending','બાકી')) + '</span><strong>' + e(money(t.pending)) + '</strong></div>';
    }
  }
  function fillAreas() {
    const sel=document.getElementById('bl-area');
    if(!sel) return;
    const opts=areaOptions();
    if(area && !opts.some(a=>a.toLowerCase()===area.toLowerCase())) area='';
    sel.innerHTML='<option value="">' + e(l('All areas','બધા વિસ્તાર')) + '</option>' +
      opts.map(a=>'<option value="' + e(a) + '"' + (a.toLowerCase()===area.toLowerCase()?' selected':'') + '>' + e(a) + '</option>').join('');
  }

  async function render(el) {
    const token=++seq;
    el.innerHTML='<div class="loading-center"><div class="spinner"></div></div>';
    const data=await App.api('/api/public/bhayu');
    if(token!==seq || App.state.mode!=='public' || App.state.publicTab!=='bhayu') return;
    members=Array.isArray(data)?data:data.members;
    if(!groups().includes(group)) group='Mumbai';
    el.innerHTML='<section class="bl-page"><header class="bl-hero"><div><h2>' + e(t('navBhayu')) + '</h2><p>' +
      e(l('See every Bhayu and their verified payments. This list is view-only.','દરેક ભાયુ અને તેમની ચકાસાયેલ ચુકવણી જુઓ. આ યાદી ફક્ત જોવા માટે છે.')) +
      '</p></div><button type="button" class="bl-download" id="bl-download">' + e(l('Download Excel','Excel ડાઉનલોડ કરો')) + '</button></header>' +
      '<div class="bl-overview" id="bl-overview"></div><div class="bl-tabs" id="bl-tabs" role="tablist"></div>' +
      '<div class="bl-filters"><input id="bl-search" class="form-control" type="search" aria-label="' + e(l('Search by name or area','નામ અથવા વિસ્તારથી શોધો')) + '" placeholder="' + e(l('Search by name or area','નામ અથવા વિસ્તારથી શોધો')) + '" value="' + e(search) + '">' +
      '<select id="bl-area" class="form-control" aria-label="' + e(l('Filter by area','વિસ્તાર પ્રમાણે જુઓ')) + '"></select></div>' +
      '<div id="bl-results"></div></section>';
    fillAreas();
    document.getElementById('bl-search').addEventListener('input',function(){search=this.value;update();});
    document.getElementById('bl-area').addEventListener('change',function(){area=this.value;update();});
    document.getElementById('bl-tabs').addEventListener('click',function(ev){
      const b=ev.target.closest('[data-group]');
      if(!b) return;
      group=b.getAttribute('data-group');
      fillAreas();update();
    });
    document.getElementById('bl-download').addEventListener('click',download);
    update();
  }

  function download() {
    if(typeof XLSX==='undefined'){App.toast(l('Excel download is not available right now.','હાલમાં Excel ડાઉનલોડ ઉપલબ્ધ નથી.'),true);return;}
    const list=filtered(true);
    const rows=[['Name','Group','Area','Pledge','Total Paid','Pending'].concat(MONTHS.map(k=>monthName(k,true)),['Other Payments'])];
    function addTotal(label,items){
      const x=total(items);
      rows.push([label+' ('+x.count+')','','',x.pledge,x.paid,x.pending].concat(MONTHS.map(k=>x.months[k]),[x.other]));
    }
    groups().forEach(g=>{
      const part=list.filter(m=>groupOf(m)===g);
      part.forEach(m=>rows.push([m.name,groupName(g,true),m.area,m.pledge>0?m.pledge:'-',m.paid,m.pending].concat(MONTHS.map(k=>m.months[k]>0?m.months[k]:'-'),[other(m)>0?other(m):'-'])));
      addTotal(groupName(g,true)+' Total',part);
    });
    addTotal('Overall Total',list);
    const ws=XLSX.utils.aoa_to_sheet(rows);
    ws['!cols']=rows[0].map((_,i)=>({wch:i===0?38:18}));
    const wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,ws,'Bhayu List');
    XLSX.writeFile(wb,'AMGBK_Bhayu_List.xlsx');
  }
  return {render:render};
})();
