import { strategyNames, styleNames } from '../engine/leadership.ts';
import type { Style } from '../engine/leadership.ts';
import { quarterLabel } from '../engine/types.ts';
import type { GameState } from '../engine/types.ts';

const styles:Record<Style,string>={
  growth:'수요가 늘 때 증산과 설비 확장을 선호합니다.',
  technology:'주력 제품에서 기술 격차를 좁히는 데 투자합니다.',
  finance:'영업이익과 투자 후 남는 현금을 중시합니다.',
  share:'가격 경쟁이 심해지면 고객과 판매 물량을 지키려 합니다.',
};
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));

// Only show the sitting CEO and announcements from closed ledgers. A successor
// has no confirmed policy until their first closing.
export function rivalWatch(s:GameState) {
  const last=s.history.at(-1);
  const rows=s.companies.filter(c=>c.id!=='sasung'&&c.leadership).map(c=>{
    const board=c.leadership!;
    const current=last?.accounts[c.id]?.management;
    const events=s.history.slice().reverse().flatMap(r=>{
      const m=r.accounts[c.id]?.management;
      if(!m)return [];
      const lines:string[]=[];
      const hire=m.replacement;
      if(hire)lines.push(`CEO 교체 · ${styleNames[m.style]} → ${styleNames[hire.style]} (${esc(hire.reason)})`);
      if(m.changed)lines.push(`${strategyNames[m.strategy]} · ${esc(m.reason)}`);
      return lines.map(text=>`<li><b>${quarterLabel(r.q)}</b><span>${text}</span></li>`);
    });
    const message=!c.active?'영업 중단':current?.replacement?'새 CEO 취임':
      current?strategyNames[current.strategy]:'첫 결산 전';
    const detail=current?.replacement ? current.replacement.reason+' 이후 경영진을 교체했습니다.' :
      !c.active?'영업 종료 전까지 발표한 전략을 확인할 수 있습니다.' : current?.reason??styles[board.style];
    const highlight=c.active&&(current?.changed||current?.replacement);
    return `<details class="rival-firm"><summary>
      <strong>${esc(c.name)}</strong><span class="rival-leader">${styleNames[board.style]} CEO</span>
      <span class="mm-chip ${highlight?'mm-active-chip':''}">${message}</span>
      <span class="rival-reason">${esc(detail)}</span></summary>
      <div class="rival-history"><p><b>${board.term}대 CEO · ${quarterLabel(board.since)} 취임</b> ${styles[board.style]}</p>
      ${events.length?`<ol>${events.join('')}</ol>`:'<p>발표된 전략 변경과 CEO 교체가 없습니다.</p>'}</div></details>`;
  });
  if(!rows.length)return '<p class="mm-empty">이전 버전으로 마친 게임에는 경쟁사 경영진 기록이 없습니다.</p>';
  return `<div class="rival-watch"><p>회사를 펼치면 전략 변경과 CEO 교체 이력을 볼 수 있습니다. 파란색은 직전 결산에서 발표된 변화입니다.</p>${rows.join('')}</div>`;
}
