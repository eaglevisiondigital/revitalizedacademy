import {handle} from '../server.mjs';
import identity from '../check/identity.mjs';

export const config={path:'/api/revenue/*'};
export default (request,context)=>handle(request,context,Netlify.env,identity);
