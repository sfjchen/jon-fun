/**
 * Every bundled daily puzzle source the server reads: the Anthropeum, Krillion, Orbs, Chainle and MapTap snapshots.
 * The NYT archives (`public/puzzle-archives`) and Chainle's word space stay out of the bundles: the server reads them
 * from the site's static files and a Supabase bucket, so each deployment stores less (src/lib/daily/nyt.ts, chainle.ts).
 */
const PUZZLES = [
  './data/anthropeum/**/*',
  './data/krillion/review/**/*',
  './data/orbs/**/*',
  './data/chainle/*',
  './data/maptap/*',
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  /** `pdf-parse` pulls pdf.js; keep it external so the API route loads the real package (avoids bundler defineProperty errors). */
  serverExternalPackages: ['pdf-parse', 'pdfjs-dist'],
  /**
   * pdf.js loads `pdf.worker.mjs` via dynamic import; Next/Vercel file tracing can omit it from the
   * serverless bundle, causing "pdf.worker.mjs not found" at runtime. Force-include the worker build.
   */
  // Read at run time from static files and Supabase instead (see PUZZLES), so no function bundle carries them.
  outputFileTracingExcludes: { '*': ['./public/puzzle-archives/**/*', './data/chainle-space/**/*'] },
  outputFileTracingIncludes: {
    '/games/chainle': ['./data/chainle/*.json'],
    '/api/krillion/*': ['./data/krillion/review/**/*'],
    // The results API replays every daily game's moves against the same puzzles, plus the Wordle word list.
    '/api/results': [...PUZZLES, './public/fivefold/words.json'],
    '/api/chainle/score': ['./data/chainle/*'],
    '/api/cron/daily': PUZZLES,
    '/api/cron/krillion': ['./data/krillion/review/**/*'],
    '/api/daily/*': PUZZLES,
    '/api/daily/maptap/floor': ['./data/maptap/*'],
    '/api/reader/extract-pdf': [
      './node_modules/pdfjs-dist/legacy/build/**/*',
      './node_modules/pdf-parse/node_modules/pdfjs-dist/legacy/build/**/*',
    ],
    // Bundle curated Jeopardy boards so the passcode-gated library can read them at runtime on Vercel.
    '/api/jeopardy/library': ['./data/jeopardy/**/*'],
    '/api/jeopardy/library/[filename]/import': ['./data/jeopardy/**/*'],
  },
  /** Playwright uses 127.0.0.1:PLAYWRIGHT_WEB_PORT; Next dev defaults to localhost — allow dev HMR (Hot Module Replacement) fetches. */
  allowedDevOrigins: ['127.0.0.1'],
  /** Hide the Next.js dev indicator in `next dev` when `PLAYWRIGHT_HIDE_NEXT_INDICATOR=1` so visual-regression snapshots don't capture it. */
  devIndicators: process.env.PLAYWRIGHT_HIDE_NEXT_INDICATOR === '1' ? false : undefined,
  async redirects() {
    return [
      { source: '/notebook', destination: '/', permanent: true },
      { source: '/notebook/:path*', destination: '/:path*', permanent: true },
      /** Legacy Ink & Paper mirror — single notebook theme only */
      { source: '/theme2', destination: '/', permanent: true },
      { source: '/theme2/leaderboards', destination: '/leaderboards', permanent: true },
      { source: '/theme2/admin/:path*', destination: '/admin/:path*', permanent: true },
      { source: '/theme2/games/:path*', destination: '/games/:path*', permanent: true },
      /** sfjc.dev's own geography dailies, retired for the publisher games they imitated. */
      { source: '/games/outline', destination: '/games/worldle', permanent: true },
      { source: '/games/hop', destination: '/games/travle', permanent: true },
      { source: '/games/pin', destination: '/games/maptap', permanent: true },
      { source: '/games/ballpark', destination: '/games/fermi', permanent: true },
      /** The wedding gift site is a folder of plain files, so its bare address opens the page file. */
      { source: '/maddie', destination: '/maddie/index.html', permanent: false },
      { source: '/goonies', destination: '/goonies/index.html', permanent: false },
      { source: '/sibbos', destination: '/sibbos/index.html', permanent: false },
      { source: '/trip', destination: '/trip/index.html', permanent: false },
      { source: '/bahamas', destination: '/bahamas/index.html', permanent: false },
      { source: '/jobs', destination: '/jobs/index.html', permanent: false },
    ]
  },
  async rewrites() {
    const origin = process.env.VERIDIAN_ORIGIN ?? 'https://veridian-whiteboard.vercel.app'
    return {
      beforeFiles: [
        { source: '/veridian', destination: `${origin}/veridian` },
        { source: '/veridian/:path*', destination: `${origin}/veridian/:path*` },
        /** Maddie and Patrick's wedding gift, a static site in its own private project. */
        { source: '/maddie/:path*', destination: 'https://maddie-wedding.vercel.app/:path*' },
        /** The Goonies Christmas games, a static site in its own project. Its live votes use /api/goonies. */
        { source: '/goonies/:path*', destination: 'https://goonies-seven.vercel.app/:path*' },
        /** The sibbos Christmas games and Secret Santa, a static site in its own project. Its votes use /api/sibbos. */
        { source: '/sibbos/:path*', destination: 'https://sibbos.vercel.app/:path*' },
        /** The spring break 2027 trip planner, a static page plus 1 API in its own project (~/dev/spring-trip). */
        { source: '/trip/:path*', destination: 'https://spring-trip-kappa.vercel.app/:path*' },
        /** Jonathan and Aditri's Nassau trip planner, a static page plus 2 APIs behind a link key (~/dev/bahamas-trip). */
        { source: '/bahamas/:path*', destination: 'https://bahamas-trip.vercel.app/:path*' },
        /** Jon's private job-search tracker, a static page plus 1 API behind a link key (~/dev/job-tracker). */
        { source: '/jobs/:path*', destination: 'https://job-tracker-opal-delta.vercel.app/:path*' },
      ],
    }
  },
  experimental: {
    /** Animates route changes with React's <ViewTransition>, so a game title glides from the Daily drawer into its page. */
    viewTransition: true,
    optimizePackageImports: [
      '@vercel/analytics',
      '@vercel/speed-insights',
      '@tiptap/react',
      '@tiptap/starter-kit',
      '@tiptap/extension-table',
      '@supabase/supabase-js',
    ],
  },
  images: {
    formats: ['image/webp', 'image/avif'],
  },
  compress: true,
  poweredByHeader: false,
}

export default nextConfig
