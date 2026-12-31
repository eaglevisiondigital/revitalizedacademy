import {getDeployStore} from '@netlify/blobs';
import {staffRoute,namespace} from './_private/staff-route.mjs';
import {financeAuth} from './_private/staff-auth.mjs';
import {stamp,css,admission,portalPublic} from './_private/generated.mjs';

export default staffRoute(stamp,css,admission,()=>{
  const store=getDeployStore({name:namespace,deployID:stamp.deploy,consistency:'strong'});
  return {
    load:key=>store.get(key,{type:'json',consistency:'strong'})
  };
},true,portalPublic?financeAuth(()=>portalPublic):financeAuth());
export const config={path:['/staff-payments-test/records/:ref','/staff-payments-test/records/:ref/:label/:id/:revision']};
