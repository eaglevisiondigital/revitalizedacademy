// Preview only. Run the same read handler and migration against disposable synthetic data.
import { journeyGet } from '../../supabase/functions/journey-link/read.ts';
import { createStore, fixtureAdmin } from '../../scripts/staging/v4-journey/store.mjs';

let database;
export default async function handler(request) {
  const {origin, hostname} = new URL(request.url);
  const deny = () => Response.json({error:'Unavailable'}, {status:404, headers:{'Cache-Control':'no-store'}});
  if (request.method !== 'GET' || !/^(?:(?:deploy-preview-\d+|[a-f0-9]{24})--revitalizedacademy\.netlify\.app|127\.0\.0\.1|localhost)$/.test(hostname)) return deny();
  if (request.headers.has('origin') && request.headers.get('origin') !== origin) return deny();
  try {
    database ??= createStore();
    return await journeyGet(request, fixtureAdmin(await database), {
      appOrigin:origin, onboardingUrl:origin + '/member/onboarding/',
    });
  } catch {
    database = undefined;
    return Response.json({error:'Preview unavailable'}, {status:503,headers:{'Cache-Control':'no-store'}});
  }
}
