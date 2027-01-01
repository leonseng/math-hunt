/* Worker for the Math Hunt static site.
 *
 * On the shared host apps.leonseng.com the game lives under /math-hunt/ (so other apps can take
 * other path prefixes); on any other hostname it owns (e.g. mathhunt.leonseng.com) it serves from
 * the root. The files themselves sit at the root of the ./_site asset directory (build.sh stages
 * them, wrangler.jsonc binds it as ASSETS), so this script only strips the prefix — and redirects
 * /math-hunt to /math-hunt/ so the relative URLs (styles.css, app.js) in index.html resolve.
 */
const PREFIX = '/math-hunt';
const SHARED_HOST = 'apps.leonseng.com';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    let assetPath;
    if (url.hostname === SHARED_HOST) {
      if (url.pathname === PREFIX) {
        return Response.redirect(`${url.origin}${PREFIX}/${url.search}`, 301);
      }
      if (!url.pathname.startsWith(`${PREFIX}/`)) {
        return new Response('Not found', { status: 404 });
      }
      assetPath = url.pathname.slice(PREFIX.length) || '/';
    } else {
      assetPath = url.pathname || '/';
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
    }

    const asset = new URL(url);
    asset.pathname = assetPath;
    return env.ASSETS.fetch(new Request(asset.toString(), { method: request.method, headers: request.headers }));
  },
};
