const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function withCors(resp) {
    const headers = new Headers(resp.headers);
    headers.delete('content-encoding');
    headers.delete('content-length');
    headers.delete('transfer-encoding');

    for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
    return new Response(resp.body, { status: resp.status, headers });
}

export async function OPTIONS() {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req) {
    const { searchParams } = new URL(req.url);
    const target = searchParams.get('url');

    if (!target) {
        return new Response('Missing ?url=', { status: 400, headers: CORS_HEADERS });
    }

    // If the client didn't URL-encode the target, query params from the
    // target will be split into the outer search params. Reconstruct by
    // appending any outer params (except 'url') back onto the target.
    const reconstructedTarget = (() => {
        try {
            const tmp = new URL(target);
            for (const [k, v] of searchParams.entries()) {
                if (k === 'url') continue;
                // avoid creating duplicate identical entries
                if (tmp.searchParams.getAll(k).includes(v)) continue;
                tmp.searchParams.append(k, v);
            }
            return tmp.toString();
        } catch {
            return target;
        }
    })();

    // ✅ Basic safety: only allow http/https
    let u;
    try {
        u = new URL(reconstructedTarget);
    } catch {
        return new Response('Invalid url', { status: 400, headers: CORS_HEADERS });
    }
    if (!['http:', 'https:'].includes(u.protocol)) {
        return new Response('Only http/https allowed', { status: 400, headers: CORS_HEADERS });
    }

    const reqHeaders = {
        Authorization: process.env.UPSTREAM_AUTH,
        Cookie: process.env.UPSTREAM_COOKIE,
        'User-Agent': 'Vercel-CORS-Proxy',
        Accept: req.headers.get('accept') ?? '*/*',
    };

    // Forward some headers (optional)
    const upstream = await fetch(u.toString(), {
        method: 'GET',
        headers: reqHeaders,
        cache: 'no-store',
    });

    return withCors(upstream);
}

export async function POST(req) {
    const { searchParams } = new URL(req.url);
    const target = searchParams.get('url');
    if (!target) return new Response('Missing ?url=', { status: 400, headers: CORS_HEADERS });

    // Reconstruct target if client didn't URL-encode inner query string
    const reconstructedTarget = (() => {
        try {
            const tmp = new URL(target);
            for (const [k, v] of searchParams.entries()) {
                if (k === 'url') continue;
                if (tmp.searchParams.getAll(k).includes(v)) continue;
                tmp.searchParams.append(k, v);
            }
            return tmp.toString();
        } catch {
            return target;
        }
    })();

    let u;
    try {
        u = new URL(reconstructedTarget);
    } catch {
        return new Response('Invalid url', { status: 400, headers: CORS_HEADERS });
    }
    if (!['http:', 'https:'].includes(u.protocol))
        return new Response('Only http/https allowed', { status: 400, headers: CORS_HEADERS });

    const contentType = req.headers.get('content-type') || 'application/json';
    const body = await req.arrayBuffer();

    const upstream = await fetch(u.toString(), {
        method: 'POST',
        headers: {
            Authorization: process.env.UPSTREAM_AUTH,
            Cookie: process.env.UPSTREAM_COOKIE,
            'Content-Type': contentType,
            'User-Agent': 'Vercel-CORS-Proxy',
        },
        body,
    });

    return withCors(upstream);
}
