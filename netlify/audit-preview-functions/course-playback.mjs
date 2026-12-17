// Only the audit Deploy Preview bundles this function. The generated module
// contains two allowed origins and the public TEST configuration, never secrets.
import * as binding from './_shared/binding.mjs';
import { servePlayback } from '../../scripts/staging/course-playback.mjs';

export default function coursePlayback(request, context) {
  return servePlayback(request, context, binding, () => Netlify.env.get('RVA_BUNNY_STREAM_EMBED_TOKEN_KEY'));
}
