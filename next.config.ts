import type { NextConfig } from 'next';

// Only our own files, Supabase and Cloudflare's "are you human?" check may load. Everything else is refused.
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : '', human = 'https://challenges.cloudflare.com';
const rules = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline' ${human}${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:", "font-src 'self'",
  `connect-src 'self' ${supabase} ${supabase.replace(/^http/, 'ws')}`, `frame-src 'self' ${human}`, "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

const config: NextConfig = {
  devIndicators: false,
  distDir: process.env.NEXT_DIST_DIR ?? '.next', // the website tests build into their own folder
  headers: async () => [{ source: '/:path*', headers: [
    { key: 'Content-Security-Policy', value: rules }, { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    { key: 'X-Frame-Options', value: 'DENY' }, { key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  ] }],
};
export default config;
