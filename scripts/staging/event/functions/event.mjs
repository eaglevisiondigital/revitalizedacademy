import {eventHandler} from '../server.mjs';
const handler=eventHandler();
export const config={path:'/api/event/*'};
export default (request,context)=>handler(request,context,Netlify.env);
