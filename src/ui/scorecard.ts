import { finalScore } from '../engine/final-score.ts';
import type { GameState } from '../engine/types.ts';

type Score = NonNullable<ReturnType<typeof finalScore>>;
type Component = Score['components'][number];

const formatMoney=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:1});
const formatRatio=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:2});
const escape=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));

function observed(item:Component['evidence'][number]) {
  if(item.value===null)return '산출 불가';
  if(typeof item.value==='string')return escape(item.value);
  const formatter=item.unit==='억 원'?formatMoney:formatRatio;
  return formatter.format(item.value)+(item.unit==='억 원'?' ':'')+item.unit;
}

function headline(score:Score,compact:boolean) {
  const adjusted=score.adjustment!==null;
  const status=score.adjustment ? score.adjustment.reason+' 종료' : '캠페인 완주';
  const title=compact?'h3':'h2';
  return `<header class="score-head${adjusted?' score-stopped':''}"><div>
    <${title}>최종 종합점수</${title}><p>${status} · ${score.quarters} / ${score.campaignLength}분기 결산</p></div>
    <div class="score-total" aria-label="100점 만점에 ${score.total}점"><strong>${score.total}</strong><span>/ ${score.max}점</span></div></header>`;
}

function adjustment(score:Score) {
  const cut=score.adjustment;
  if(!cut)return '';
  const change=cut.points<0?`−${Math.abs(cut.points)}`:`+${cut.points}`;
  return `<p class="score-adjustment"><b>${cut.reason} 조정 ${change}점</b><span>항목 합계 ${score.subtotal}점 · 완료 비율 ${formatRatio.format(100*cut.completionRatio)}% · 상한 ${cut.cap}점</span></p>`;
}

export function finalScoreSummary(s:GameState,q:number):string {
  if(s.status==='playing'||s.history.at(-1)?.q!==q)return '';
  const score=finalScore(s);
  return score?`<section class="final-score score-summary" aria-label="캠페인 최종 점수" data-score-view="summary">
    ${headline(score,true)}${adjustment(score)}</section>`:'';
}

function componentRow(component:Component) {
  const {id,label,points,max,evidence}=component;
  const facts=evidence.map(item=>`<div><dt>${escape(item.label)}</dt><dd>${observed(item)}</dd></div>`).join('');
  return `<article class="score-component" data-score-component="${id}"><header><h3>${escape(label)}</h3>
    <strong>${points}<small> / ${max}점</small></strong></header>
    <meter min="0" max="${max}" value="${points}" aria-label="${escape(label)} 득점">${points} / ${max}</meter>
    <dl class="score-evidence">${facts}</dl></article>`;
}

export function finalScorecard(s:GameState):string {
  if(s.status==='playing')return '';
  const score=finalScore(s);
  if(!score)return '';
  const formulas=score.components.map(c=>`<div><dt>${escape(c.label)} · ${c.max}점</dt><dd>${escape(c.explanation)}</dd></div>`).join('');
  const cap=score.adjustment?`<div><dt>${score.adjustment.reason} 조정</dt><dd>${escape(score.adjustment.explanation)}</dd></div>`:'';
  return `<section class="final-score score-full" aria-label="캠페인 최종 점수" data-score-view="full">
    ${headline(score,false)}${adjustment(score)}<div class="score-components">${score.components.map(componentRow).join('')}</div>
    <details class="score-formulas"><summary>항목별 배점과 계산식</summary>
    <dl>${formulas}${cap}</dl></details></section>`;
}
