// Shared route metadata catalog used by both Express SSR SEO injection and React client navigation.

export const CANONICAL_SITE_ORIGIN = 'https://gowtham.ai.studio';
export const CONTACT_EMAIL = 'gowthamscoder@gmail.com';
export const CREATOR_PORTFOLIO_URL = 'https://gowthamsecs.vercel.app/';

export interface GuideMeta {
  slug: string;
  path: string;
  title: string;
  headline: string;
  description: string;
  readingTime: string;
  category: string;
  updatedAt: string;
}

export interface PageMeta {
  path: string;
  title: string;
  description: string;
  robots?: string;
  ogType?: 'website' | 'article';
}

export const GUIDE_PAGES: GuideMeta[] = [
  {
    slug: 'how-to-make-a-ringtone',
    path: '/guides/how-to-make-a-ringtone',
    title: 'How to Make a Ringtone From Your Own Audio | Ringtone Studio',
    headline: 'How to Make a Custom Ringtone From Your Own Audio Files',
    description:
      'Step-by-step guide to creating a clean 30-second ringtone from your own MP3, WAV, M4A, or FLAC audio files with fade-in mastering and format export.',
    readingTime: '6 min read',
    category: 'Tutorials',
    updatedAt: '2026-06-15',
  },
  {
    slug: 'android-ringtone-guide',
    path: '/guides/android-ringtone-guide',
    title: 'How to Set a Custom Ringtone on Android | Ringtone Studio',
    headline: 'How to Set a Custom MP3 Ringtone on Any Android Phone',
    description:
      'Complete walkthrough for transferring your custom MP3 or WAV ringtone to Android and assigning it as your default call tone or per-contact alert.',
    readingTime: '6 min read',
    category: 'Android',
    updatedAt: '2026-06-15',
  },
  {
    slug: 'iphone-ringtone-guide',
    path: '/guides/iphone-ringtone-guide',
    title: 'How to Set a Custom Ringtone on iPhone (M4R) | Ringtone Studio',
    headline: 'How to Install a Custom M4R Ringtone on iPhone Using GarageBand or Finder',
    description:
      'Learn how to add a custom 30-second M4R or AAC ringtone to your iPhone via GarageBand directly on iOS or using Mac Finder and Windows iTunes.',
    readingTime: '7 min read',
    category: 'iPhone & iOS',
    updatedAt: '2026-06-15',
  },
  {
    slug: 'mp3-vs-m4r-vs-wav',
    path: '/guides/mp3-vs-m4r-vs-wav',
    title: 'MP3 vs M4R vs WAV: Ringtone Formats Explained | Ringtone Studio',
    headline: 'MP3 vs M4R vs WAV: Which Audio Format Should You Choose for Ringtones?',
    description:
      'Compare MP3, Apple M4R, and lossless WAV ringtone formats across device compatibility, bitrate, file size, and speaker clarity.',
    readingTime: '6 min read',
    category: 'Audio Formats',
    updatedAt: '2026-06-15',
  },
  {
    slug: 'choose-best-ringtone-part',
    path: '/guides/choose-best-ringtone-part',
    title: 'How to Choose the Best 30-Second Ringtone Part | Ringtone Studio',
    headline: 'How to Choose the Best 30-Second Section for an Unmistakable Ringtone',
    description:
      'Practical tips on picking the ideal hook, matching mood energy, dialing in volume loudness, and adding smooth fades so every call stands out.',
    readingTime: '6 min read',
    category: 'Audio Craft',
    updatedAt: '2026-06-15',
  },
  {
    slug: 'copyright-safe-ringtones',
    path: '/guides/copyright-safe-ringtones',
    title: 'Copyright-Safe Ringtones: Audio Ownership Guide | Ringtone Studio',
    headline: 'Using Audio You Own: A Practical Guide to Copyright-Safe Ringtones',
    description:
      'Understand what audio you can safely turn into custom ringtones, including original recordings, Creative Commons tracks, royalty-free stems, and voice notes.',
    readingTime: '6 min read',
    category: 'Rights & Safety',
    updatedAt: '2026-06-15',
  },
];

export const STATIC_PAGES: Record<string, PageMeta> = {
  '/': {
    path: '/',
    title: 'Ringtone Studio – AI Audio to Mood Ringtone Maker',
    description:
      'Upload audio files you own or have permission to use, select moods, analyze lyrics and beats, and export mastered 30-second MP3, M4R, and WAV ringtones.',
    ogType: 'website',
  },
  '/about': {
    path: '/about',
    title: 'About Ringtone Studio – Creator & Audio Philosophy',
    description:
      'Learn about Ringtone Studio, created by Gowtham to help creators turn personal audio recordings and owned music into crisp 30-second ringtones.',
    ogType: 'website',
  },
  '/contact': {
    path: '/contact',
    title: 'Contact Ringtone Studio | Support & Feedback',
    description:
      'Get in touch with Gowtham at Ringtone Studio for product feedback, bug reports, accessibility questions, or legal inquiries via gowthamscoder@gmail.com.',
    ogType: 'website',
  },
  '/privacy': {
    path: '/privacy',
    title: 'Privacy Policy | Ringtone Studio',
    description:
      'Read how Ringtone Studio processes audio ephemerally, stores local preferences, discloses Google AdSense cookies, and respects user privacy.',
    ogType: 'website',
  },
  '/terms': {
    path: '/terms',
    title: 'Terms of Service | Ringtone Studio',
    description:
      'Review the Ringtone Studio Terms of Service, including audio ownership rules, copyright restrictions, acceptable use, and warranty disclaimers.',
    ogType: 'website',
  },
  '/dmca': {
    path: '/dmca',
    title: 'Copyright & DMCA Policy | Ringtone Studio',
    description:
      'Information for copyright holders on submitting a formal DMCA notice or rights inquiry to Ringtone Studio at gowthamscoder@gmail.com.',
    ogType: 'website',
  },
  '/guides': {
    path: '/guides',
    title: 'Ringtone Guides & Audio Tutorials | Ringtone Studio',
    description:
      'Browse original step-by-step guides covering custom Android and iPhone ringtones, audio formats (MP3, M4R, WAV), mastering tips, and copyright safety.',
    ogType: 'website',
  },
};

export const NOT_FOUND_META: PageMeta = {
  path: '/404',
  title: '404 Page Not Found | Ringtone Studio',
  description: 'The requested page could not be found on Ringtone Studio.',
  robots: 'noindex, nofollow, noarchive, nosnippet',
  ogType: 'website',
};

export const ADMIN_META: PageMeta = {
  path: '/admin',
  title: 'Admin Manager – Ringtone Studio',
  description: 'Private Ringtone Studio operations dashboard.',
  robots: 'noindex, nofollow, noarchive, nosnippet',
  ogType: 'website',
};

export function normalizePathname(rawPathname: string): string {
  const clean = (rawPathname || '/').split('?')[0].split('#')[0];
  if (clean === '/' || clean === '') return '/';
  return clean.replace(/\/+$/, '') || '/';
}

export function resolvePageMeta(rawPathname: string): {
  meta: PageMeta;
  isKnownRoute: boolean;
  isAdmin: boolean;
  guide: GuideMeta | null;
} {
  const pathname = normalizePathname(rawPathname);

  if (/^\/admin(?:\/|$)/i.test(pathname)) {
    return {
      meta: ADMIN_META,
      isKnownRoute: true,
      isAdmin: true,
      guide: null,
    };
  }

  const staticPage = STATIC_PAGES[pathname];
  if (staticPage) {
    return {
      meta: staticPage,
      isKnownRoute: true,
      isAdmin: false,
      guide: null,
    };
  }

  const matchedGuide = GUIDE_PAGES.find((g) => g.path === pathname);
  if (matchedGuide) {
    return {
      meta: {
        path: matchedGuide.path,
        title: matchedGuide.title,
        description: matchedGuide.description,
        ogType: 'article',
      },
      isKnownRoute: true,
      isAdmin: false,
      guide: matchedGuide,
    };
  }

  return {
    meta: NOT_FOUND_META,
    isKnownRoute: false,
    isAdmin: false,
    guide: null,
  };
}
