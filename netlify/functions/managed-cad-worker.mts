import {managedCadApp,managedCadEnvironment} from './_shared/managed-cad.mjs';
export default async (_request: Request, context: unknown) => {
  try {
    return Response.json(await managedCadApp(managedCadEnvironment({get:(name:string)=>Netlify.env.get(name)},context)).worker());
  } catch {
    return Response.json({error:'managed_collection_unavailable'},{status:503});
  }
};
export const config={schedule:'*/5 * * * *'};
