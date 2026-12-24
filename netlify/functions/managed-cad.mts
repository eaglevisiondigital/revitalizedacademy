import {managedCadApp,managedCadEnvironment} from './_shared/managed-cad.mjs';
export default async (request: Request, context: unknown) => {
  try {
    return await managedCadApp(managedCadEnvironment({get:(name:string)=>Netlify.env.get(name)},context)).handle(request);
  } catch {
    return Response.json({error:'payments_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
  }
};
export const config={path:'/api/payments/managed/:action'};
