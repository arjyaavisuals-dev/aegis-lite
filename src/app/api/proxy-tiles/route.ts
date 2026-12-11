import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

function isAllowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'cartocdn.com' || host.endsWith('.cartocdn.com');
}

// Basemap requests are redirected to CARTO so the visitor's browser fetches
// them directly. Server-side fetches from Vercel's datacenter IPs are refused
// by CARTO ("Failed to fetch tile"), while browsers are served normally and
// CARTO sends permissive CORS headers.
export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get('url');

  if (!url) {
    return NextResponse.json({ error: 'Missing url parameter' }, { status: 400 });
  }

  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return NextResponse.json({ error: 'Invalid url parameter' }, { status: 400 });
  }

  // Only allow cartocdn.com over https to prevent open redirect/proxy abuse
  if (target.protocol !== 'https:' || !isAllowedHost(target.hostname)) {
    return NextResponse.json({ error: 'Forbidden domain' }, { status: 403 });
  }

  return new NextResponse(null, {
    status: 307,
    headers: {
      Location: target.toString(),
      'Cache-Control': 'public, max-age=86400, s-maxage=31536000',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
