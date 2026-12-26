import {reviewHandler} from '../server.mjs';
import {exercise} from '../check/hosted.mjs';
const handler=reviewHandler();
const rehearsal=exercise();
export const config={path:'/api/recovery/*'};
export default (request,context)=>new URL(request.url).pathname.startsWith('/api/recovery/exercise-')
  ? rehearsal(request,context,Netlify.env)
  : handler(request,context,Netlify.env);
