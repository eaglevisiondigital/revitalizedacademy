import {route} from '../issuer.mjs';
import {stamp,css} from '../generated.mjs';
const handle=route(stamp,css);
export default async (request,context)=>handle(request,context);
export const config={path:'/foundations-test/*'};
