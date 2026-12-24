// Vercel function behind /view/:id and /more/:id (see vercel.json).
// Link previews (Discord, LinkedIn, Slack...) read the HTML without running the
// app, so this returns the normal index.html with the tags of that one project.
// If anything fails the visitor still gets the page, with the site-wide tags.
const SITE = 'https://portfolio.atitkharel.com.np';
const DATA_URL = 'https://api.atitkharel.com.np/portfolio/atit/full';
const TIMEOUT_MS = 4000;

const escapeHtml = (text) => String(text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const shorten = (text, max = 200) => {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    return clean.length <= max ? clean : clean.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
};

function withProjectTags(html, project, owner, page) {
    const title = `${project.title} | ${owner}`;
    const description = shorten(project.description);
    const image = /^https:\/\//.test(project.image || '') ? encodeURI(decodeURI(project.image)) : null;
    const url = `${SITE}/${page}/${project.id}`;
    const tags = [
        `<title>${escapeHtml(title)}</title>`,
        `<link rel="canonical" href="${escapeHtml(url)}"/>`,
        ...[
            ['name', 'description', description],
            ['property', 'og:type', 'article'],
            ['property', 'og:site_name', `${owner} | Portfolio`],
            ['property', 'og:title', project.title],
            ['property', 'og:description', description],
            ['property', 'og:url', url],
            ['property', 'og:image', image],
            ['property', 'og:image:alt', image && project.title],
            // most pictures are tall phone shots: a thumbnail fits them better than a wide banner
            ['name', 'twitter:card', 'summary'],
        ].filter(([, , value]) => value)
            .map(([kind, name, value]) => `<meta ${kind}="${name}" content="${escapeHtml(value)}"/>`),
    ].join('');
    return html
        .replace(/<title>[^<]*<\/title>/i, '')
        .replace(/<link rel="canonical"[^>]*>/gi, '')
        .replace(/<meta (?:name="description"|property="og:[^"]*"|name="twitter:[^"]*")[^>]*>/gi, '')
        .replace('</head>', () => `${tags}</head>`);
}

async function handler(req, res) {
    const { id, page } = req.query;
    const protocol = req.headers['x-forwarded-proto'] || 'https';
    let html;
    try {
        // the cookie lets this work on Vercel preview deployments, which need a login
        const response = await fetch(`${protocol}://${req.headers.host}/index.html`, {
            headers: req.headers.cookie ? { cookie: req.headers.cookie } : {},
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        html = response.ok ? await response.text() : '';
    } catch (error) {
        html = '';
    }
    if (!html.includes('id="root"')) {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Location', '/');
        return res.status(302).end();
    }

    let cache = 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400';
    try {
        const response = await fetch(DATA_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!response.ok) throw new Error(`data ${response.status}`);
        const data = await response.json();
        const project = data.portfolio.find((entry) => String(entry.id) === String(id));
        if (project) html = withProjectTags(html, project, data.title, page === 'more' ? 'more' : 'view');
    } catch (error) {
        console.error('preview tags skipped:', error.message);
        cache = 'no-store';
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', cache);
    return res.status(200).send(html);
}

module.exports = handler;
module.exports.withProjectTags = withProjectTags;
