import {route} from './_private/issuer.mjs';
import {stamp,css} from './_private/generated.mjs';
const handle=route(stamp,css);
export default async (request,context)=>handle(request,context);
export const config={path:['/foundations-test','/foundations-test/start','/foundations-test/enroll',
  '/foundations-test/checkout/:ref','/foundations-test/checkout/:ref/review']};
