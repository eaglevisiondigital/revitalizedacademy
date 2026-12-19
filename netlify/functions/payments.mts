import {paymentApp} from './_shared/payments.mjs';
const env={get:(name:string)=>Netlify.env.get(name)};
export default async function(request:Request){
 try{return await paymentApp(env).handle(request);}catch{return new Response(JSON.stringify({error:'payments_unavailable'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});}
}
export const config={path:[
 '/api/payments/summary','/api/payments/staff-list',
  '/api/payments/staff-checkout-safety','/api/payments/staff-create',
 '/api/payments/begin','/api/payments/complete','/api/payments/refresh','/api/payments/cancel-recurring',
 '/api/payments/staff-invoice-list','/api/payments/staff-invoice-global-list','/api/payments/staff-invoice-create',
 '/api/payments/staff-invoice-edit','/api/payments/staff-invoice-send',
 '/api/payments/staff-invoice-external','/api/payments/staff-invoice-void',
 '/api/payments/staff-invoice-reconcile','/api/payments/staff-invoice-mark-paid','/api/payments/staff-nmi-reverse',
]};
