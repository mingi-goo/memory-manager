import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, createGame } from '../src/engine/index.ts';
import { officeTerms } from '../src/engine/organization.ts';
import { directiveDialog } from '../src/ui/directives.ts';
import { annualDialog } from '../src/ui/annual.ts';
import { choose } from './policies.mjs';

test('자연 발행된 재무 지시에는 실제 집행 화면·판정 기준·현장 반론이 함께 표시된다',()=>{
  const seen=new Set(),routes=new Set();
  for(const seed of [42,41]){
    let state=createGame(seed,60);
    while(state.status==='playing'){
      const draft=choose(state,'balanced');
      for(const order of state.companies[0].org.directives.filter(x=>x.office)){
        const terms=officeTerms(order);
        if(order.status==='open'){
          const before=JSON.stringify(state);
          const {title,body,foot}=directiveDialog(state,draft,order.id);
          assert.match(title,/장사지원실/);
          assert.ok(body.includes(terms.target));
          assert.ok(body.includes(terms.alternative));
          assert.match(body,/office-counter/);
          assert.match(foot,new RegExp('data-route="'+terms.route+'"'));
          if(order.office.optional)assert.match(body,/무회신|답하지 않아도/);
          assert.equal(JSON.stringify(state),before);
          seen.add(order.kind);routes.add(terms.route);
        }
        if(terms.route==='annual' && order.office.year===Math.floor(state.quarterIndex/4) &&
          state.quarterIndex%4===3 && ['open','accepted','revised'].includes(order.status)){
          assert.ok(annualDialog(state,draft).body.includes(terms.target));
        }
      }
      state=advance(state,draft,state.quarterIndex);
    }
  }
  assert.deepEqual([...seen].sort(),['bonusCap','researchFocus','stockSale','waferCut','wageCap']);
  assert.equal(routes.size,4);
});
