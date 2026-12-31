import {getDeployStore} from '@netlify/blobs';
import {staffRoute,namespace} from './_private/staff-route.mjs';
import {stamp,css,admission} from './_private/generated.mjs';

export default staffRoute(stamp,css,admission,()=>{
  const store=getDeployStore({name:namespace,deployID:stamp.deploy,consistency:'strong'});
  return {
    load:key=>store.get(key,{type:'json',consistency:'strong'})
  };
},true);
export const config={path:['/staff-payments-test/records/:ref','/staff-payments-test/records/:ref/:label/:id/:revision']};
