// Single source of truth for Ringtone Studio backend SEO, GEO, AEO, AIO, and SXO metadata.
// Used by Express routes (/ads.txt, /robots.txt, /sitemap.xml, /llms.txt, /llms-full.txt,
// /manifest.webmanifest, /api/meta) and SSR/initial HTML head injection.

import {
  CANONICAL_SITE_ORIGIN,
  CONTACT_EMAIL,
  GUIDE_PAGES,
  resolvePageMeta,
} from '../data/pagesMeta.ts';

export interface FaqEntry {
  question: string;
  answer: string;
}

export interface HowToStepEntry {
  name: string;
  text: string;
  position: number;
}

export const SITE_META = {
  brandName: 'Ringtone Studio',
  title: 'Ringtone Studio – AI Audio to Mood Ringtone Maker',
  shortTitle: 'Ringtone Studio',
  adminTitle: 'Admin Manager – Ringtone Studio',
  contactEmail: CONTACT_EMAIL,
  description:
    'Upload an audio file, enter a direct audio URL, or paste a YouTube link. Ringtone Studio analyzes lyrics, emotions, and beats to extract and export mastered 30-second MP3, M4R, and WAV ringtones.',
  shortDescription:
    'AI-powered audio studio that turns songs and audio you have rights to into mood-matched 30-second MP3, M4R, and WAV ringtones.',
  themeColor: '#000000',
  backgroundColor: '#000000',
  locale: 'en_US',
  language: 'en',
  category: 'MultimediaApplication',
  ogImagePath: '/og-image.jpg',
  ogImageAlt: 'Ringtone Studio precision dark audio waveform mastering interface',
  keywords: [
    'AI ringtone maker',
    'audio to ringtone converter',
    'mood-based ringtone creator',
    'iPhone M4R ringtone generator',
    'MP3 320kbps ringtone cutter',
    'AI chorus detector',
    'audio mastering ringtone studio',
    'custom phone ringtone editor',
  ],
  moods: [
    { id: 'motivational', label: 'Motivational', summary: 'High-conviction anthemic hooks, rising builds, and empowering lyrics.' },
    { id: 'happy', label: 'Happy / Jolly', summary: 'Bright major-key choruses, upbeat grooves, and uplifting melodies.' },
    { id: 'sad', label: 'Sad', summary: 'Emotional vocal bridges, poignant lyrics, and reflective melodies.' },
    { id: 'romantic', label: 'Romantic', summary: 'Warm intimate vocals, tender choruses, and soulful phrasing.' },
    { id: 'mass', label: 'Mass / Attitude', summary: 'Heavy bass drops, bold swagger hooks, and punchy percussive entries.' },
    { id: 'energetic', label: 'Energetic', summary: 'Peak-energy drops, fast rhythmic drives, and high-impact transitions.' },
    { id: 'peaceful', label: 'Peaceful', summary: 'Calm acoustic motifs, ambient pads, and gentle melodic phrases.' },
  ],
  inputSources: [
    { name: 'Audio File Upload', formats: 'MP3, WAV, M4A, AAC, FLAC, OGG (audio you own or have rights to use)' },
    { name: 'YouTube Link', formats: 'Standard youtube.com, youtu.be, and music links' },
    { name: 'Direct Audio URL', formats: 'Public HTTPS links to downloadable audio files you own or control' },
  ],
  exportFormats: [
    { id: 'mp3', label: 'MP3', quality: '320 kbps CBR', compatibility: 'Android & universal playback' },
    { id: 'm4r', label: 'M4R', quality: 'AAC 256 kbps', compatibility: 'Apple iPhone native ringtones' },
    { id: 'wav', label: 'WAV', quality: 'Lossless PCM', compatibility: 'Uncompressed studio master' },
  ],
  features: [
    'Full-track lyric, emotion, beat, and section analysis',
    '7 selectable moods with multi-mood blending',
    'Automatic extraction of the highest-impact 30-second ringtone window',
    'Interactive waveform trimming with customizable fade-in, fade-out, and loudness mastering',
    'Supports audio file upload, direct audio URL, and YouTube links with rights confirmation',
    'High-quality export to MP3 (320 kbps), iPhone M4R (AAC 256 kbps), and lossless WAV',
  ],
  howToSteps: [
    {
      position: 1,
      name: 'Load your audio source',
      text: 'Upload an audio file (MP3, WAV, M4A, FLAC, OGG), paste a YouTube link, or enter a direct audio URL after confirming audio rights.',
    },
    {
      position: 2,
      name: 'Choose one or more moods',
      text: 'Select from Sad, Happy / Jolly, Motivational, Romantic, Mass / Attitude, Energetic, or Peaceful—or blend multiple moods together.',
    },
    {
      position: 3,
      name: 'Analyze the full track',
      text: 'Ringtone Studio analyzes lyrics, emotions, beat drops, tempo, and musical sections to pinpoint the strongest segment matching your mood.',
    },
    {
      position: 4,
      name: 'Preview, fine-tune, and export',
      text: 'Preview the cut on the waveform, adjust start/end times or mastering settings if desired, and download a high-quality MP3, M4R, or WAV ringtone.',
    },
  ] as HowToStepEntry[],
  faqs: [
    {
      question: 'What kind of audio sources can I use with Ringtone Studio?',
      answer:
        'You can upload your own audio files in MP3, WAV, M4A, AAC, FLAC, or OGG format, provide a direct audio file URL, or paste a YouTube link for audio you own or have permission to customize.',
    },
    {
      question: 'Can I select multiple moods for a single song?',
      answer:
        'Yes. Ringtone Studio supports multi-mood selection so you can combine moods—such as Energetic + Motivational or Romantic + Peaceful—and find a section that blends both emotional tones.',
    },
    {
      question: 'Which input sources and audio formats are supported?',
      answer:
        'You can upload local audio files (MP3, WAV, M4A, AAC, FLAC, OGG) or provide a direct HTTPS URL to an audio file you own or have permission to edit.',
    },
    {
      question: 'Can I create an iPhone ringtone (.m4r) from my audio?',
      answer:
        'Yes. Export your mastered ringtone directly as M4R (AAC 256 kbps) for iPhone, MP3 (320 kbps) for Android and universal use, or lossless WAV for editing.',
    },
    {
      question: 'Does Ringtone Studio process audio cleanly with fades and loudness mastering?',
      answer:
        'Yes. Every exported ringtone is trimmed to your chosen segment with smooth fade-in/fade-out processing and balanced output levels so it sounds crisp when a call arrives.',
    },
    {
      question: 'Are my uploaded audio files stored or shared?',
      answer:
        'No. Audio files are processed solely to generate your ringtone download and are not archived permanently or shared with third parties.',
    },
    {
      question: 'Is Ringtone Studio free to use?',
      answer:
        'Yes. Ringtone Studio runs directly in your browser with no account required to upload your audio, analyze moods, preview cuts, and download ringtones.',
    },
  ] as FaqEntry[],
} as const;

export function resolvePublicBaseUrl(req?: {
  protocol?: string;
  headers?: Record<string, string | string[] | undefined>;
  get?: (name: string) => string | undefined;
}): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    try {
      const parsed = new URL(configured);
      return `${parsed.protocol}//${parsed.host}`;
    } catch {
      // fall through to request headers
    }
  }
  if (req) {
    const rawProto =
      (Array.isArray(req.headers?.['x-forwarded-proto'])
        ? req.headers?.['x-forwarded-proto'][0]
        : req.headers?.['x-forwarded-proto']) ||
      req.protocol ||
      'https';
    const proto = String(rawProto).split(',')[0].trim() === 'http' ? 'http' : 'https';
    const rawHost =
      (Array.isArray(req.headers?.['x-forwarded-host'])
        ? req.headers?.['x-forwarded-host'][0]
        : req.headers?.['x-forwarded-host']) ||
      (typeof req.get === 'function' ? req.get('host') : undefined) ||
      'localhost:3000';
    const host = String(rawHost).split(',')[0].trim().replace(/[^a-zA-Z0-9.:[\]-]/g, '');
    if (host) return `${proto}://${host}`;
  }
  return CANONICAL_SITE_ORIGIN;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildAdsTxt(): string {
  return '# Replace with: google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0\n';
}

export function buildStructuredDataGraph(baseUrl: string) {
  const canonicalHome = `${baseUrl}/`;
  const ogImageUrl = `${baseUrl}${SITE_META.ogImagePath}`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${baseUrl}/#organization`,
        name: SITE_META.brandName,
        url: canonicalHome,
        email: CONTACT_EMAIL,
        logo: {
          '@type': 'ImageObject',
          url: ogImageUrl,
        },
        description: SITE_META.description,
      },
      {
        '@type': 'WebSite',
        '@id': `${baseUrl}/#website`,
        url: canonicalHome,
        name: SITE_META.brandName,
        description: SITE_META.description,
        inLanguage: SITE_META.language,
        publisher: { '@id': `${baseUrl}/#organization` },
      },
      {
        '@type': 'WebApplication',
        '@id': `${baseUrl}/#webapp`,
        name: SITE_META.brandName,
        url: canonicalHome,
        description: SITE_META.description,
        applicationCategory: SITE_META.category,
        operatingSystem: 'All',
        browserRequirements: 'Requires a modern web browser with Web Audio API support.',
        inLanguage: SITE_META.language,
        image: ogImageUrl,
        screenshot: ogImageUrl,
        featureList: [...SITE_META.features],
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
        publisher: { '@id': `${baseUrl}/#organization` },
      },
      {
        '@type': 'HowTo',
        '@id': `${baseUrl}/#howto`,
        name: 'How to make a mood-matched ringtone with Ringtone Studio',
        description:
          'Turn audio files you own or authorized direct audio URLs into mastered 30-second MP3, M4R, or WAV ringtones matched to your selected mood.',
        totalTime: 'PT1M',
        tool: [{ '@type': 'HowToTool', name: 'Ringtone Studio Web App' }],
        step: SITE_META.howToSteps.map((s) => ({
          '@type': 'HowToStep',
          position: s.position,
          name: s.name,
          text: s.text,
          url: `${canonicalHome}#step-${s.position}`,
        })),
      },
      {
        '@type': 'FAQPage',
        '@id': `${baseUrl}/#faq`,
        mainEntity: SITE_META.faqs.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: faq.answer,
          },
        })),
      },
    ],
  };
}

export function buildRobotsTxt(_requestBaseUrl?: string): string {
  const aiCrawlers = [
    'Googlebot',
    'Bingbot',
    'OAI-SearchBot',
    'GPTBot',
    'ChatGPT-User',
    'PerplexityBot',
    'ClaudeBot',
    'Claude-Web',
    'Google-Extended',
    'Applebot-Extended',
  ];
  const lines = [
    '# Ringtone Studio — Search & Generative Engine Crawlers Policy',
    'User-agent: *',
    'Allow: /',
    'Allow: /ads.txt',
    'Allow: /sitemap.xml',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    ...aiCrawlers.flatMap((agent) => [
      `User-agent: ${agent}`,
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /api/',
      '',
    ]),
    `Sitemap: ${CANONICAL_SITE_ORIGIN}/sitemap.xml`,
    '',
  ];
  return lines.join('\n');
}

export function buildSitemapXml(
  _requestBaseUrl?: string,
  lastModIso = new Date().toISOString().slice(0, 10)
): string {
  const entries = [
    { loc: `${CANONICAL_SITE_ORIGIN}/`, changefreq: 'weekly', priority: '1.0' },
    { loc: `${CANONICAL_SITE_ORIGIN}/about`, changefreq: 'monthly', priority: '0.8' },
    { loc: `${CANONICAL_SITE_ORIGIN}/contact`, changefreq: 'monthly', priority: '0.7' },
    { loc: `${CANONICAL_SITE_ORIGIN}/privacy`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${CANONICAL_SITE_ORIGIN}/terms`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${CANONICAL_SITE_ORIGIN}/dmca`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${CANONICAL_SITE_ORIGIN}/guides`, changefreq: 'weekly', priority: '0.9' },
    ...GUIDE_PAGES.map((guide) => ({
      loc: `${CANONICAL_SITE_ORIGIN}${guide.path}`,
      changefreq: 'monthly',
      priority: '0.85',
    })),
  ];

  const urls = entries
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${escapeXml(lastModIso)}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function buildLlmsTxt(baseUrl: string): string {
  const canonicalOrigin = CANONICAL_SITE_ORIGIN || baseUrl;
  return [
    `# ${SITE_META.brandName}`,
    '',
    `> ${SITE_META.description}`,
    '',
    '## Key Capabilities',
    ...SITE_META.features.map((f) => `- ${f}`),
    '',
    '## Supported Moods (Multi-select)',
    ...SITE_META.moods.map((m) => `- **${m.label}**: ${m.summary}`),
    '',
    '## Export Formats',
    ...SITE_META.exportFormats.map((f) => `- **${f.label}** (${f.quality}): ${f.compatibility}`),
    '',
    '## Editorial Guides',
    ...GUIDE_PAGES.map((g) => `- [${g.headline}](${canonicalOrigin}${g.path})`),
    '',
    '## Links',
    `- [Ringtone Studio](${canonicalOrigin}/): Main audio mastering and mood-based ringtone maker.`,
    `- [About](${canonicalOrigin}/about): Creator & platform mission.`,
    `- [Contact](${canonicalOrigin}/contact): Direct support (${CONTACT_EMAIL}).`,
    `- [Privacy Policy](${canonicalOrigin}/privacy): Data handling & AdSense disclosure.`,
    `- [Terms of Service](${canonicalOrigin}/terms): Audio ownership and usage rules.`,
    `- [DMCA](${canonicalOrigin}/dmca): Copyright notice and takedown policy.`,
    `- [Sitemap](${canonicalOrigin}/sitemap.xml): Public indexable URLs.`,
    '',
  ].join('\n');
}

export function buildLlmsFullTxt(baseUrl: string): string {
  const canonicalOrigin = CANONICAL_SITE_ORIGIN || baseUrl;
  return [
    `# ${SITE_META.brandName} — Complete Reference`,
    '',
    `Canonical URL: ${canonicalOrigin}/`,
    `Contact: ${CONTACT_EMAIL}`,
    `Category: ${SITE_META.category}`,
    'Pricing: Free ($0 USD)',
    '',
    '## Summary',
    SITE_META.description,
    '',
    '## How It Works',
    ...SITE_META.howToSteps.map((s) => `${s.position}. **${s.name}**: ${s.text}`),
    '',
    '## Supported Input Sources (Owned Audio Only)',
    ...SITE_META.inputSources.map((src) => `- **${src.name}**: ${src.formats}`),
    '',
    '## Supported Mood Profiles (Single or Multi-Mood Selection)',
    ...SITE_META.moods.map((m) => `- **${m.label}** (\`${m.id}\`): ${m.summary}`),
    '',
    '## Export Formats & Audio Quality',
    ...SITE_META.exportFormats.map(
      (f) => `- **${f.label}** (\`.${f.id}\`, ${f.quality}): ${f.compatibility}`
    ),
    '',
    '## Frequently Asked Questions (AEO)',
    ...SITE_META.faqs.flatMap((faq) => [`### ${faq.question}`, faq.answer, '']),
    '## Privacy & Crawling Policy',
    '- Private admin and API routes (`/admin`, `/api/*`) are disallowed from indexing.',
    `- Public documentation endpoints: ${canonicalOrigin}/llms.txt, ${canonicalOrigin}/llms-full.txt, ${canonicalOrigin}/api/meta, ${canonicalOrigin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildWebManifest(_baseUrl: string) {
  return {
    id: '/',
    name: SITE_META.brandName,
    short_name: 'Ringtone',
    description: SITE_META.shortDescription,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['window-controls-overlay', 'standalone'],
    orientation: 'any',
    background_color: SITE_META.backgroundColor,
    theme_color: SITE_META.themeColor,
    lang: SITE_META.language,
    prefer_related_applications: false,
    categories: ['music', 'utilities', 'entertainment'],
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
    shortcuts: [
      {
        name: 'New Ringtone',
        short_name: 'New Audio',
        description: 'Upload audio you own to create a mood-matched ringtone.',
        url: '/',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Ringtone Guides',
        short_name: 'Guides',
        description: 'Read tutorials on Android, iPhone M4R, and audio formats.',
        url: '/guides',
        icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}

export function buildPublicMetaPayload(baseUrl: string) {
  return {
    brandName: SITE_META.brandName,
    title: SITE_META.title,
    description: SITE_META.description,
    contactEmail: CONTACT_EMAIL,
    canonicalUrl: `${CANONICAL_SITE_ORIGIN}/`,
    ogImageUrl: `${baseUrl}${SITE_META.ogImagePath}`,
    llmsUrl: `${baseUrl}/llms.txt`,
    llmsFullUrl: `${baseUrl}/llms-full.txt`,
    sitemapUrl: `${CANONICAL_SITE_ORIGIN}/sitemap.xml`,
    manifestUrl: `${baseUrl}/manifest.webmanifest`,
    keywords: [...SITE_META.keywords],
    moods: SITE_META.moods,
    inputSources: SITE_META.inputSources,
    exportFormats: SITE_META.exportFormats,
    features: [...SITE_META.features],
    howToSteps: SITE_META.howToSteps,
    faqs: SITE_META.faqs,
    structuredData: buildStructuredDataGraph(CANONICAL_SITE_ORIGIN),
  };
}

/**
 * Injects per-route SEO/GEO/AEO/AIO tags and JSON-LD into index.html right before </head>.
 * Keeps /admin and 404 strictly noindex/nofollow while giving every public page its own
 * unique title, meta description, canonical URL, OpenGraph, and Twitter metadata.
 */
export function injectSeoHeadTags(
  html: string,
  baseUrl: string,
  pathname: string
): string {
  const { meta, isKnownRoute, isAdmin } = resolvePageMeta(pathname);
  const canonicalPath = meta.path === '/' ? '/' : meta.path;
  const pageUrl = `${CANONICAL_SITE_ORIGIN}${canonicalPath}`;
  const ogImageUrl = `${baseUrl}${SITE_META.ogImagePath}`;
  const robotsDirective =
    isAdmin || !isKnownRoute
      ? 'noindex, nofollow, noarchive, nosnippet'
      : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';

  const safeTitle = escapeHtmlAttr(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeUrl = escapeHtmlAttr(pageUrl);
  const safeImage = escapeHtmlAttr(ogImageUrl);
  const safeImageAlt = escapeHtmlAttr(SITE_META.ogImageAlt);
  const safeKeywords = escapeHtmlAttr(SITE_META.keywords.join(', '));
  const safeOgType = escapeHtmlAttr(meta.ogType || 'website');

  const jsonLdScript =
    isAdmin || !isKnownRoute
      ? ''
      : `\n    <script id="ringtone-studio-jsonld" type="application/ld+json">${JSON.stringify(
          buildStructuredDataGraph(CANONICAL_SITE_ORIGIN)
        ).replace(/</g, '\\u003c')}</script>`;

  const headAdditions = [
    `    <meta name="robots" content="${robotsDirective}" />`,
    `    <meta name="googlebot" content="${robotsDirective}" />`,
    `    <meta name="keywords" content="${safeKeywords}" />`,
    `    <meta name="application-name" content="${escapeHtmlAttr(SITE_META.brandName)}" />`,
    `    <link rel="canonical" href="${safeUrl}" />`,
    `    <link rel="manifest" href="/manifest.webmanifest" />`,
    `    <link rel="alternate" type="text/plain" title="LLMs Context" href="${baseUrl}/llms.txt" />`,
    `    <link rel="alternate" type="text/plain" title="LLMs Full Reference" href="${baseUrl}/llms-full.txt" />`,
    `    <meta property="og:type" content="${safeOgType}" />`,
    `    <meta property="og:site_name" content="${escapeHtmlAttr(SITE_META.brandName)}" />`,
    `    <meta property="og:locale" content="${SITE_META.locale}" />`,
    `    <meta property="og:url" content="${safeUrl}" />`,
    `    <meta property="og:image" content="${safeImage}" />`,
    `    <meta property="og:image:type" content="image/jpeg" />`,
    `    <meta property="og:image:alt" content="${safeImageAlt}" />`,
    `    <meta name="twitter:title" content="${safeTitle}" />`,
    `    <meta name="twitter:description" content="${safeDesc}" />`,
    `    <meta name="twitter:image" content="${safeImage}" />`,
    `    <meta name="twitter:image:alt" content="${safeImageAlt}" />`,
  ].join('\n');

  let updated = html.replace(
    /<title>[\s\S]*?<\/title>/i,
    `<title>${safeTitle}</title>`
  );
  updated = updated.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${safeDesc}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${safeTitle}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${safeDesc}" />`
  );

  updated = updated
    .replace(/\s*<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/gi, '')
    .replace(/\s*<meta\s+name="googlebot"\s+content="[^"]*"\s*\/?>/gi, '')
    .replace(/\s*<meta\s+name="keywords"\s+content="[^"]*"\s*\/?>/gi, '')
    .replace(/\s*<meta\s+name="application-name"\s+content="[^"]*"\s*\/?>/gi, '')
    .replace(/\s*<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/gi, '')
    .replace(/\s*<link\s+rel="manifest"\s+href="[^"]*"\s*\/?>/gi, '')
    .replace(/\s*<link\s+rel="alternate"\s+type="text\/plain"[^>]*\/?>/gi, '')
    .replace(/\s*<meta\s+property="og:(?:type|site_name|locale|url|image(?::type|:alt)?)"\s+content="[^"]*"\s*\/?>/gi, '')
    .replace(/\s*<meta\s+name="twitter:(?:title|description|image|image:alt)"\s+content="[^"]*"\s*\/?>/gi, '')
    .replace(/\s*<!-- RINGTONE_STUDIO_SEO_START -->[\s\S]*?<!-- RINGTONE_STUDIO_SEO_END -->/g, '');

  const block = `\n    <!-- RINGTONE_STUDIO_SEO_START -->\n${headAdditions}${jsonLdScript}\n    <!-- RINGTONE_STUDIO_SEO_END -->\n  `;
  return updated.replace(/<\/head>/i, `${block}</head>`);
}
