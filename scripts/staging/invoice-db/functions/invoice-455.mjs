import {getDeployStore} from '@netlify/blobs';
import {serve} from '../runtime.mjs';

export const config={path:['/api/payments/staff-invoice-create','/api/payments/staff-invoice-list','/api/invoice-proof']};

export default async function invoice(request,context) {
  return serve(request,context,()=>getDeployStore({name:'invoice-455',consistency:'strong'}));
}
