import {managedCadEnvironment} from './_shared/managed-cad.mjs';
import {managedCadPage} from './_shared/managed-cad-page.mjs';

export default (request: Request,context: unknown) => {
  try {
    managedCadEnvironment({get:(name:string)=>Netlify.env.get(name)},context);
    return managedCadPage(request);
  } catch {
    return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
  }
};
export const config={path:['/membership-payments/','/membership-payments/portal.js']};
