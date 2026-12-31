import {getDeployStore} from '@netlify/blobs';
import {staffRoute,namespace} from './_private/staff-route.mjs';
import {financeAuth} from './_private/staff-auth.mjs';
import {stamp,css,admission,portalPublic} from './_private/generated.mjs';

export default staffRoute(stamp,css,admission,()=>{
  const store=getDeployStore({name:namespace,deployID:stamp.deploy,consistency:'strong'});
  return {
    create:(key,value)=>store.setJSON(key,value,{onlyIfNew:true}),
    load:key=>store.get(key,{type:'json',consistency:'strong'})
  };
},false,portalPublic?financeAuth(()=>portalPublic):financeAuth());
export const config={path:['/staff-payments-test/sign-in','/staff-payments-test/manual',
 '/staff-payments-test/roster','/staff-payments-test/roster-proof/:expires/:digest',
 '/staff-payments-test/start','/staff-payments-test/review','/staff-payments-test/create']};
