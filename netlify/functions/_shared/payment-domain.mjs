import {createHash, randomBytes} from 'node:crypto';

export class PaymentError extends Error {
  constructor(code, status=400) { super(code); this.code=code; this.status=status; }
}
export const hash = value => createHash('sha256').update(value).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
export const tokenHash = value => {
  if (!/^[A-Za-z0-9_-]{43}$/.test(value||'')) throw new PaymentError('link_unavailable',404);
  return hash(value);
};
export function cents(value) {
  const s=String(value);
  if (!/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(s)) throw new PaymentError('invalid_amount');
  const [a,b='']=s.split('.'); const n=Number(a)*100+Number(b.padEnd(2,'0'));
  if (!Number.isSafeInteger(n)||n<=0||n>2000000000) throw new PaymentError('invalid_amount');
  return n;
}
export const decimal = n => { if(!Number.isSafeInteger(n)||n<0)throw new PaymentError('invalid_amount'); return (n/100).toFixed(2); };
export function equalSplit(total,count) {
  if(!Number.isInteger(total)||total<=0||![2,3,4].includes(count))throw new PaymentError('invalid_plan');
  const base=Math.floor(total/count); return Array.from({length:count},(_,i)=>base+(i<total%count?1:0));
}
export function validatePlan(spec,now=new Date()) {
  if (!['webinar','program_plan','coaching','custom'].includes(spec.product)) throw new PaymentError('invalid_product');
  const approvedRoute=(spec.country==='CA'&&spec.currency==='CAD'&&spec.route==='CA_NMI')||
    (spec.country==='US'&&spec.currency==='USD'&&spec.route==='US_NMI');
  if (!approvedRoute) throw new PaymentError('country_route_unavailable');
  // Accept the four published enrollment tiers and the two prior catalog
  // codes. Price, eligibility and cadence still come from the signed plan.
  if(spec.product==='program_plan'&&!/^holistic_foundations_(monthly_99|3_month|6_month|annual|monthly_flex|annual_established)$/.test(spec.plan_code||''))throw new PaymentError('invalid_plan');
  const preset={webinar:5000}[spec.product];
  const total=preset??spec.total_cents;
  if(!Number.isInteger(total)||total<=0||total>2000000000)throw new PaymentError('invalid_amount');
  const mode=spec.mode;
  if(spec.product==='webinar'&&mode!=='one_time')throw new PaymentError('invalid_plan');
  if(!['one_time','monthly','installments'].includes(mode)||mode==='monthly'&&spec.product!=='program_plan')throw new PaymentError('invalid_plan');
  const items=spec.schedule;
  if(!Array.isArray(items)||(mode==='installments'?![2,3,4].includes(items.length):items.length!==1))throw new PaymentError('invalid_schedule');
  let sum=0,last=0;
  for (const item of items) {
    if(!Number.isInteger(item.amount_cents)||item.amount_cents<=0)throw new PaymentError('invalid_amount');
    const due=Date.parse(item.due_at); if(!Number.isFinite(due)||due<now.getTime()-300000||due<last)throw new PaymentError('invalid_due_date');
    last=due;sum+=item.amount_cents;
  }
  if(sum!==total)throw new PaymentError('unbalanced_plan');
  if(spec.expires_at&&(Date.parse(spec.expires_at)<=now.getTime()||!Number.isFinite(Date.parse(spec.expires_at))))throw new PaymentError('invalid_expiration');
  return {...spec,total_cents:total,mode};
}
