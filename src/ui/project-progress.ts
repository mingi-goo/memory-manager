import { activeResearch, rampLoss } from '../engine/operations.ts';
import type { CapitalProject, ResearchProject, Operations } from '../engine/operations.ts';
import { FAB_INSTALLMENTS, PACKAGE_INSTALLMENTS, RESEARCH_SPECS } from '../engine/ops-config.ts';
import { investmentsOf, quarterLabel, researchesOf } from '../engine/types.ts';
import type { Decision, GameState, Investment, Research } from '../engine/types.ts';

type Track = {
  kind: Investment | Research;
  area: 'construction' | 'research';
  name: string;
  status: string;
  detail: string;
  percent: number;
};
const facilities = { fab: 'DRAM 팹 신설', packaging: 'HBM 패키징 증설' };
const date = (q:number) => q < 0 ? '취임 전' : quarterLabel(q);
const amount = (n:number) => n.toLocaleString('ko-KR', { maximumFractionDigits: 1 });

export function constructionTrack(p:CapitalProject, q:number):Track {
  // Each paid installment advances one stage. Installment amounts are unequal,
  // and missed payments delay commissioning without advancing construction.
  const stages = p.kind === 'fab' ? FAB_INSTALLMENTS.length : PACKAGE_INSTALLMENTS.length;
  const ready = p.ready ?? q + stages - p.paidStages;
  const status = p.ready === null ? `${p.paidStages}/${stages}단계 · ${date(ready)} 가동 예정`
    : p.ready > q ? '준공 · 가동 대기' : `${date(ready)} 가동`;
  const delay = p.delay ? ` · 누적 지연 ${p.delay}분기` : '';
  return {
    kind:p.kind, area:'construction', name:facilities[p.kind],
    status:`${date(p.started)} 착공 · ${status}${delay}`,
    detail:`납부 ${amount(p.paid)} / ${amount(p.total)}억 원`,
    percent:100 * p.paidStages / stages,
  };
}

export function researchTrack(r:ResearchProject):Track {
  const review=r.delay ? ` · 시제품 재검증으로 ${r.delay}분기 지연` : r.reviewed ? ' · 시제품 검증 통과' : '';
  return {
    kind:r.kind, area:'research', name:RESEARCH_SPECS[r.kind].title,
    status:`${date(r.started)} 착수 · 연구 중${review}`,
    detail:`집행 ${amount(r.paid)} / ${amount(r.total)}억 원`,
    // An active project can be very close to completion. Reserve 100% for completion.
    percent:Math.min(99.9, Math.round(1000 * r.progress / r.target) / 10),
  };
}

export function rolloutNotice(o:Operations,kind:Research) {
  const rollout=o.rollouts?.[kind];
  if(!rollout || rollout.qualifies<o.opening.q) return '';
  const label=`${rollout.level+1}세대 고객 인증`;
  if(rollout.qualifies===o.opening.q) return label+' 완료';
  const loss=rampLoss(o,kind);
  return `${label} 중 · ${date(rollout.qualifies)}부터 입찰`+
    (loss>0 ? ` · 이번 신규 투입 수율 −${amount(100*loss)}%p` : '');
}

export function pendingConstruction(d:Decision):Track[] {
  return investmentsOf(d).map(kind=>({
    kind, area:'construction', name:facilities[kind], status:'착공안 · 분기 확정 전', detail:'', percent:0,
  }));
}

export function projectTracks(s:GameState, d:Decision):Track[] {
  const { ops, id } = s.companies[0], q = s.quarterIndex;
  const tracks = ops.projects.filter(p => p.ready === null || p.ready >= q).map(p => constructionTrack(p,q));
  tracks.push(...activeResearch(ops).map(researchTrack));
  const last = s.history.at(-1);
  for (const r of last?.accounts[id].ops.researchSpending ?? []) {
    if (r.completed) tracks.push({
      kind:r.kind, area:'research', name:RESEARCH_SPECS[r.kind].title,
      status:`${date(last!.q)} 완료 · 기술 ${ops.tech[r.kind]}단계`, detail:rolloutNotice(ops,r.kind), percent:100,
    });
  }
  if (s.status === 'playing') {
    tracks.push(...pendingConstruction(d));
    for (const kind of researchesOf(d)) tracks.push({
      kind, area:'research', name:RESEARCH_SPECS[kind].title, status:'연구안 · 분기 확정 전', detail:'', percent:0,
    });
  }
  return tracks;
}

export function progressBar(t:Track) {
  return `<span class="project-rail ${t.area}" role="progressbar" aria-label="${t.name} · ${t.status}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${t.percent}"><i style="width:${t.percent}%"></i></span>`;
}

export function progressRow(t:Track, view:'overview'|'card'|'inspector') {
  const title = view === 'card' ? t.status : t.name;
  const showDetail=view!=='overview' && !(view==='card' && t.area==='research' && t.percent===100);
  const notes = [view !== 'card' && t.status, showDetail && t.detail].filter(Boolean).join(' · ');
  return `<div class="project-row"><div><b>${title}</b><strong>${t.percent}%</strong></div>
    ${progressBar(t)}${notes ? `<small>${notes}</small>` : ''}</div>`;
}
