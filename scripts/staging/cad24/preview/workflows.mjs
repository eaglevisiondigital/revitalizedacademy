// Pure TEST models. Synthetic roles describe fixture facts, never user authorization.
// R12/13 and R16 follow #350's pending assignment and plan-change checks.
// R22 follows managed-cad-collection.sql. R23 follows the monthly enrollment due check.
const freeze = Object.freeze;
const monthly = freeze({cents: 9900, months: 1, label: 'CA$99 monthly'});
const quarterly = freeze({cents: 26700, months: 3, label: 'CA$267 every three months'});
const plans = freeze({monthly, quarterly});
// These booleans stand in for prechecked staff scope, market, active catalog and membership.
const management = freeze({financeScope: true, marketEligible: true, activePlans: true,
  membershipActive: true, enrollmentAutopay: false});
const fixtures = freeze({
  R12: freeze({...management, state: 'pending', plan: 'monthly', revision: 1, mandate: false, anchored: false,
    started: false, nextDue: null}),
  R13: freeze({...management, state: 'pending', plan: 'quarterly', revision: 1, mandate: false, anchored: false,
    started: false, nextDue: null}),
  R16: freeze({...management, verifiedPayer: true, cancelPending: false,
    state: 'active', plan: 'monthly', mandate: true, anchored: true, commitmentMet: true,
    nextDue: 14, quote: 'none'}),
  R22: freeze({financeScope: true, state: 'active', cycle: 2, nextDue: 14, cadVerified: true}),
  R23: freeze({state: 'active', plan: 'monthly', cents: 9900, nextDue: 0, recurring: 'active',
    membershipActive: true, accessActive: false, termsMatch: true, enrollmentReady: true}),
});

function requireFact(condition) {
  if (!condition) throw new Error('This TEST transition is unavailable.');
}

// Fail on missing facts or unsupported inputs. Never copy arbitrary data into a result.
function exact(record, keys) {
  requireFact(record !== null && typeof record === 'object' && Object.getPrototypeOf(record) === Object.prototype &&
    Reflect.ownKeys(record).length === keys.length && keys.every(key => {
      const field = Object.getOwnPropertyDescriptor(record, key);
      return field?.enumerable && Object.hasOwn(field, 'value');
    }));
}

export function workflowFixture(id) {
  requireFact(typeof id === 'string' && Object.hasOwn(fixtures, id));
  return freeze({id, currency: 'CAD', attemptOpen: false, ...fixtures[id]});
}

function sameFacts(record, template, dynamic) {
  exact(record, Object.keys(template));
  for (const key of Object.keys(template)) {
    if (!dynamic.includes(key)) requireFact(record[key] === template[key]);
  }
}

// Day numbers are relative to a fixed synthetic review date. No clock or stored state.
export function transition(record, action) {
  const initial = workflowFixture(Object.getOwnPropertyDescriptor(record ?? {}, 'id')?.value);
  switch (initial.id) {
    case 'R12':
    case 'R13': {
      sameFacts(record, initial, []);
      exact(action, ['type', 'role', 'target', 'revision']);
      const target = initial.plan === 'monthly' ? 'quarterly' : 'monthly';
      requireFact(action.type === 'replace' && action.role === 'finance' && action.target === target &&
        action.revision === record.revision);
      return freeze({...initial, plan: target, revision: record.revision + 1});
    }
    case 'R16': {
      sameFacts(record, initial, ['quote']);
      if (record.quote === 'none') {
        exact(action, ['type', 'role', 'target']);
        requireFact(action.type === 'propose' && action.role === 'finance' && action.target === 'quarterly');
        return freeze({...initial, quote: 'proposed'});
      }
      exact(action, ['type', 'role', 'cents', 'months', 'effectiveDay', 'reviewDay']);
      requireFact(record.quote === 'proposed' && action.type === 'approve' && action.role === 'assigned-payer' &&
        action.cents === quarterly.cents && action.months === quarterly.months &&
        action.effectiveDay === record.nextDue && Number.isSafeInteger(action.reviewDay) &&
        action.reviewDay >= 0 && action.reviewDay < Math.min(14, record.nextDue));
      // Only record the synthetic decision. The active plan and due date stay intact.
      return freeze({...initial, quote: 'scheduled'});
    }
    case 'R22': {
      sameFacts(record, initial, ['state', 'cadVerified']);
      exact(action, ['type', 'role']);
      requireFact(action.role === 'finance' && typeof record.cadVerified === 'boolean');
      const pause = action.type === 'pause' && record.state === 'active';
      const resume = action.type === 'resume' && record.state === 'paused' && record.cadVerified;
      requireFact(pause || resume);
      return freeze({...initial, state: pause ? 'paused' : 'active', cadVerified: record.cadVerified});
    }
    case 'R23': {
      const eligibility = ['membershipActive', 'accessActive', 'termsMatch', 'enrollmentReady'];
      sameFacts(record, initial, eligibility);
      exact(action, ['type']);
      requireFact(action.type === 'review' && eligibility.every(key => typeof record[key] === 'boolean') &&
        eligibility.some(key => record[key] === false));
      // No eligible collection branch exists in this preview.
      return freeze({...record, state: 'hold', recurring: 'attention', nextDue: null});
    }
  }
}

export function demonstrate(id) {
  const start = workflowFixture(id);
  const result = (before, after, detail) => freeze({id, before, after, detail});
  if (id === 'R12' || id === 'R13') {
    const target = id === 'R12' ? 'quarterly' : 'monthly';
    const updated = transition(start, {type: 'replace', role: 'finance', target, revision: start.revision});
    return result(plans[start.plan].label + ' pending', plans[updated.plan].label + ' pending',
      'The same subscription keeps its pending status. The previous setup version expires. No start date is set.');
  }
  if (id === 'R16') {
    const offer = transition(start, {type: 'propose', role: 'finance', target: 'quarterly'});
    const decision = transition(offer, {type: 'approve', role: 'assigned-payer', cents: quarterly.cents,
      months: quarterly.months, effectiveDay: offer.nextDue, reviewDay: 1});
    return result('Staff propose ' + quarterly.label, 'Payer approves the proposed terms',
      'The change is ' + decision.quote + ' for the next renewal. The current plan remains ' +
        plans[decision.plan].label + '.');
  }
  if (id === 'R22') {
    const paused = transition(start, {type: 'pause', role: 'finance'});
    const resumed = transition(paused, {type: 'resume', role: 'finance'});
    return result('Active · due on day ' + start.nextDue, 'Resumed · due on day ' + resumed.nextDue,
      'While ' + paused.state + ', the schedule is excluded from collection. Resuming preserves the cycle and due date.');
  }
  const held = transition(start, {type: 'review'});
  return result('Monthly enrollment due today', 'Enrollment on ' + held.state,
    'Member access is inactive. The next due date clears before any payment attempt.');
}
