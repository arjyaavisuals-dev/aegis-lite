import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
// Give the first style/sprite/tile burst room on serverless platforms.
export const maxDuration = 30;

const MAX_REDIRECTS = 3;

function isAllowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'cartocdn.com' || host.endsWith('.cartocdn.com');
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get('url');

  if (!url) {
    return NextResponse.json({ error: 'Missing url parameter' }, { status: 400 });
  }

  try {
    // Only allow cartocdn.com domains to prevent open proxy abuse
    let target = new URL(url);
    if (target.protocol !== 'https:' || !isAllowedHost(target.hostname)) {
      return NextResponse.json({ error: 'Forbidden domain' }, { status: 403 });
    }

    let response: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      response = await fetch(target.toString(), {
        // Redirects are followed manually so every hop stays on the allowlist.
        redirect: 'manual',
        headers: {
          'Accept': '*/*',
          'User-Agent': 'Osiris-Tile-Proxy/1.0',
        },
        // Skip Next's data cache: tiles/styles can exceed its 2 MB item limit
        // on Vercel. Caching is handled by the Cache-Control header below.
        cache: 'no-store',
        signal: AbortSignal.timeout(20000),
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) break;
        const next = new URL(location, target);
        if (next.protocol !== 'https:' || !isAllowedHost(next.hostname)) {
          return NextResponse.json({ error: 'Forbidden redirect' }, { status: 403 });
        }
        target = next;
        continue;
      }
      break;
    }

    if (!response || !response.ok) {
      return NextResponse.json(
        { error: 'Failed to fetch tile' },
        { status: response?.status && response.status >= 400 ? response.status : 502 },
      );
    }

    const data = await response.arrayBuffer();

    // Forward the content-type from the upstream response
    const contentType = response.headers.get('content-type') || 'application/octet-stream';

    return new NextResponse(data, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        // Browser + Vercel CDN caching (replaces the Next data cache).
        'Cache-Control': 'public, max-age=86400, s-maxage=31536000, stale-while-revalidate=86400',
        'Access-Control-Allow-Origin': '*',
      },
    });

  } catch (error) {
    console.error('Tile proxy error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
