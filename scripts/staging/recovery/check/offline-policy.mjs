// Test-only RPC fixture. No network, settings or database access.
import { hash } from 'node:crypto';
import { base } from '../authority.mjs';

export const decisionURL=base+'/rest/v1/rpc/rva_recovery456_decision';
export const offlineReader='offline.reader.synthetic';

export function reply(options, policy) {
  const {p_op,p_nonce,p_binding}=JSON.parse(options.body);
  const source=typeof policy==='string'?policy:JSON.stringify({binding:p_binding,revision:1,...policy});
  if (!source) return Response.json(null);
  return Response.json({
    nonce:p_nonce,op:p_op,enabled:true,stopped:false,revision:1,
    policy_digest:hash('sha256',source),policy:source,
  });
}
