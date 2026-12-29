import {reviewHandler} from '../server.mjs';

const handler=reviewHandler();
export const config={path:'/api/recovery/*'};
export default (request,context)=>handler(request,context,Netlify.env);
