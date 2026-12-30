// The checkout function has no enrollment writer or fallback store.
import {getDeployStore} from '@netlify/blobs';
import {route} from './_private/issuer.mjs';
import {storeName} from './_private/enrollment.mjs';
import {stamp,css} from './_private/generated.mjs';
const handle=route(stamp,css,'checkout',()=>{
  const store=getDeployStore({name:storeName,deployID:stamp.deploy,consistency:'strong'});
  return {load:key=>store.get(key,{type:'json',consistency:'strong'})};
});
export default async (request,context)=>handle(request,context);
export const config={path:['/foundations-test/checkout/:ref','/foundations-test/checkout/:ref/review']};
