import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Disc3,
  FileAudio,
  SlidersHorizontal,
  Sparkles,
  Users,
  Volume2,
  Waves,
} from 'lucide-react';
import { GUIDE_PAGES } from '../data/pagesMeta';
import { ADMIN_THEME_LIST, AdminLightThemeId } from './admin/adminThemes';

interface HomeLandingProps {
  onNavigate: (path: string) => void;
  onJumpToTool: () => void;
}

interface HomeHeroProps {
  onStartTool: () => void;
  onNavigate: (path: string) => void;
  theme?: 'dark' | 'light';
  glassTheme?: AdminLightThemeId;
  onSelectGlassTheme?: (id: AdminLightThemeId) => void;
}

export const HOME_FAQS = [
  {
    question: 'What audio sources can I use with Ringtone Studio?',
    answer:
      'You can upload audio files directly from your device (MP3, WAV, M4A, AAC, FLAC, or OGG), enter a direct audio file URL, or paste a YouTube link for audio you own or have permission to customize.',
  },
  {
    question: 'Do I need to confirm rights before processing audio?',
    answer:
      'Yes. Before loading or decoding any file, direct URL, or YouTube link, you must tick the confirmation checkbox stating that you own the audio or hold rights to use it.',
  },
  {
    question: 'How does the AI mood selection pick the best section of a song?',
    answer:
      'After you choose one or more moods—such as Motivational, Happy / Jolly, Sad, Romantic, Mass / Attitude, Energetic, or Peaceful—the studio scans acoustic dynamics, beat drops, tempo changes, vocal sections, and lyrics to score candidate 30-second highlights matched to your selection.',
  },
  {
    question: 'Can I blend multiple moods on one track?',
    answer:
      'Yes. You can select any combination of moods together (for instance Energetic + Motivational or Romantic + Peaceful), and the analyzer weighs all chosen emotional qualities when ranking candidate ringtone windows.',
  },
  {
    question: 'Can I edit the suggested timestamps manually after analysis?',
    answer:
      'Absolutely. Once analysis completes, the interactive Waveform Studio opens with draggable start and end markers, vocal/backing balance sliders, EQ tone shaping, fade-in/fade-out controls, and real-time audio preview.',
  },
  {
    question: 'Which export formats work for iPhone vs. Android?',
    answer:
      'Export 320 kbps MP3 for Android phones and universal alerts, or 256 kbps AAC M4R for native Apple iPhone ringtones under 30 seconds. Uncompressed lossless WAV is also available if you want to customize the clip further in GarageBand or an audio editor.',
  },
  {
    question: 'Are my uploaded audio files stored or shared publicly?',
    answer:
      'No. Audio files are processed solely to decode waveforms, analyze mood highlights, and generate your download. Uploaded files are not shared or published, and any saved ringtones live only inside your local browser storage.',
  },
  {
    question: 'Why is there a 30-second target window for ringtones?',
    answer:
      'Mobile carriers typically route unanswered calls to voicemail after 20 to 30 seconds, and Apple iOS enforces a strict 30-second ceiling for native .m4r ringtones. Keeping ringtones between 20 and 30 seconds ensures reliable looping and wide device compatibility.',
  },
  {
    question: 'Is Ringtone Studio free to use without creating an account?',
    answer:
      'Yes. You can upload owned audio, analyze mood segments, master fade-ins and loudness, preview in the studio, and export ringtones directly in your browser without registration.',
  },
];

export const HomeHeroBanner: React.FC<HomeHeroProps> = ({
  onStartTool,
  onNavigate,
  theme = 'light',
  glassTheme = 'alabaster',
  onSelectGlassTheme,
}) => (
  <section className="w-full pt-3.5 sm:pt-7 pb-4 sm:pb-6">
    <div
      data-glass-pane
      className="studio-glass-pane rounded-2xl sm:rounded-3xl p-4 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 lg:gap-10 items-center"
    >
      <div className="lg:col-span-7 space-y-3.5 sm:space-y-4">
        <p className="font-mono text-[11px] sm:text-xs uppercase tracking-wider font-semibold text-[var(--st-green-ink)]">
          AI Audio Workspace · File, URL &amp; YouTube Mood Trimmer
        </p>
        <h1 className="text-2xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[var(--st-ink)] leading-[1.12] sm:leading-[1.08] [text-wrap:balance]">
          Turn songs and recordings you own into mood-matched ringtones
        </h1>
        <p className="text-sm sm:text-base leading-relaxed text-[var(--st-ink-muted)] max-w-2xl">
          Upload an audio file, enter a direct audio URL, or paste a YouTube link you have rights
          to customize. Ringtone Studio analyzes lyrics, musical energy, beats, and song sections to
          isolate the clearest 30-second hook for your chosen mood—then masters fades and exports
          crisp MP3, iPhone M4R, or lossless WAV files right in your browser.
        </p>
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
          <button
            type="button"
            onClick={onStartTool}
            className="studio-btn-primary min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold cursor-pointer active:scale-[0.98]"
          >
            <span>Load Your Audio Below</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <a
            href="/guides/how-to-make-a-ringtone"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/guides/how-to-make-a-ringtone');
            }}
            className="studio-btn-secondary min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold active:scale-[0.98]"
          >
            <span>Read Step-by-Step Guide</span>
          </a>
        </div>
      </div>

      <div className="lg:col-span-5 rounded-2xl studio-glass-well p-3.5 sm:p-5 space-y-3 text-xs">
        <div className="grid grid-cols-2 lg:grid-cols-1 gap-x-3 gap-y-2.5 lg:gap-0 lg:space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-0.5 lg:border-b border-[var(--st-divider)] lg:pb-2.5">
            <span className="text-[11px] sm:text-xs text-[var(--st-ink-muted)]">Input Sources</span>
            <span className="font-mono font-semibold text-[var(--st-ink)]">File · URL · YouTube</span>
          </div>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-0.5 lg:border-b border-[var(--st-divider)] lg:pb-2.5">
            <span className="text-[11px] sm:text-xs text-[var(--st-ink-muted)]">Selectable Moods</span>
            <span className="font-mono font-semibold text-[var(--st-green-ink)]">7 Moods + Blending</span>
          </div>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-0.5 lg:border-b border-[var(--st-divider)] lg:pb-2.5">
            <span className="text-[11px] sm:text-xs text-[var(--st-ink-muted)]">Ringtone Exports</span>
            <span className="font-mono font-semibold text-[var(--st-sky-ink)]">MP3 · M4R · WAV</span>
          </div>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-0.5 lg:border-b border-[var(--st-divider)] lg:pb-2.5">
            <span className="text-[11px] sm:text-xs text-[var(--st-ink-muted)]">Rights Standard</span>
            <span className="font-mono font-semibold text-[var(--st-ink)]">Owned / Authorized</span>
          </div>
        </div>

        {onSelectGlassTheme && (
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--st-divider)] lg:border-t-0 lg:pt-0.5">
            <span className="text-[var(--st-ink-muted)]">Glass Surface</span>
            <div className="flex items-center gap-2 sm:gap-1.5" role="group" aria-label="Glass surface theme">
              {ADMIN_THEME_LIST.map((preset) => {
                const selected = theme === 'light' && glassTheme === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={`${preset.label} white glass theme`}
                    aria-label={`${preset.label} white glass theme`}
                    aria-pressed={selected}
                    onClick={() => onSelectGlassTheme(preset.id)}
                    className={`w-7 h-7 sm:w-6 sm:h-6 rounded-full border transition-all cursor-pointer ${
                      selected
                        ? 'ring-2 ring-[var(--st-accent)] ring-offset-1 scale-110 border-black/25'
                        : 'border-black/15 hover:scale-105'
                    }`}
                    style={{ backgroundColor: preset.swatch }}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  </section>
);

export const StudioOverviewAndCapabilities: React.FC<{ onOpenStudio: () => void }> = ({
  onOpenStudio,
}) => (
  <div className="space-y-7 sm:space-y-10 pt-2">
    {/* Who It Is For + How It Works */}
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
      <div
        data-glass-pane
        className="lg:col-span-5 studio-glass-pane rounded-2xl sm:rounded-3xl p-4 sm:p-7 space-y-4 flex flex-col justify-between"
      >
        <div className="space-y-3 sm:space-y-4">
          <div className="flex items-center gap-2.5 text-[var(--st-sky-ink)]">
            <Users className="w-4 h-4 shrink-0" />
            <span className="font-mono text-xs uppercase tracking-wider font-semibold">
              Who Ringtone Studio Is For
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--st-ink)] [text-wrap:balance]">
            Built for musicians, audio hobbyists, and personal customization
          </h2>
          <p className="text-sm leading-relaxed text-[var(--st-ink-muted)]">
            Whether you write beats in a home studio, hold licensed royalty-free tracks for video
            production, or want to turn a family voice recording into an unforgettable caller alert,
            Ringtone Studio saves time by automatically spotting strong hooks and preparing
            speaker-ready ringtone exports without requiring desktop DAW software.
          </p>
        </div>
        <ul className="space-y-2.5 text-xs sm:text-sm text-[var(--st-ink-muted)] pt-3 border-t border-[var(--st-divider)]">
          <li className="flex items-start gap-2.5">
            <span className="font-mono tabular-nums text-[var(--st-green-ink)] font-semibold">01.</span>
            <span>Independent artists turning original demos or chorus stems into phone tones.</span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="font-mono tabular-nums text-[var(--st-green-ink)] font-semibold">02.</span>
            <span>iPhone and Android owners converting personal WAV/FLAC collections to M4R or MP3.</span>
          </li>
          <li className="flex items-start gap-2.5">
            <span className="font-mono tabular-nums text-[var(--st-green-ink)] font-semibold">03.</span>
            <span>Podcast hosts and sound designers extracting crisp notification alerts.</span>
          </li>
        </ul>
      </div>

      <div
        data-glass-pane
        className="lg:col-span-7 studio-glass-pane rounded-2xl sm:rounded-3xl p-4 sm:p-7 space-y-4 sm:space-y-5"
      >
        <div className="space-y-1">
          <span className="font-mono text-xs uppercase tracking-wider font-semibold text-[var(--st-green-ink)]">
            How It Works
          </span>
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--st-ink)]">
            Four steps from full audio track to finished ringtone
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5">
          {[
            {
              num: '01',
              title: 'Load Your Audio Source',
              body: 'Upload an MP3, WAV, M4A, FLAC, or OGG file, enter a direct audio URL, or paste a YouTube link after confirming usage rights.',
            },
            {
              num: '02',
              title: 'Select Target Moods',
              body: 'Pick one or combine multiple moods—Motivational, Happy / Jolly, Sad, Romantic, Mass / Attitude, Energetic, or Peaceful.',
            },
            {
              num: '03',
              title: 'Analyze Song Structure',
              body: 'Our analyzer scans beats, emotional arcs, lyrics, and dynamic peaks to spotlight the most memorable 30-second window.',
            },
            {
              num: '04',
              title: 'Master & Export Cleanly',
              body: 'Fine-tune waveform edges, apply fade-out ramps and speaker loudness balancing, and download MP3, M4R, or WAV.',
            },
          ].map((step) => (
            <div
              key={step.num}
              className="rounded-2xl studio-glass-well p-3.5 sm:p-4 space-y-1.5 transition-colors hover:border-[var(--st-border-strong)]"
            >
              <span className="font-mono tabular-nums text-xs font-semibold text-[var(--st-green-ink)]">
                Step {step.num}
              </span>
              <h3 className="text-sm font-bold text-[var(--st-ink)]">{step.title}</h3>
              <p className="text-xs leading-relaxed text-[var(--st-ink-muted)]">{step.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>

    {/* Core Studio Capabilities */}
    <section className="space-y-4 sm:space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-3 border-b border-[var(--st-border)] pb-3.5 sm:pb-4">
        <div className="space-y-1">
          <span className="font-mono text-xs uppercase tracking-wider font-semibold text-[var(--st-aqua-ink)]">
            Core Capabilities
          </span>
          <h2 className="text-xl sm:text-3xl font-bold text-[var(--st-ink)]">
            Engineered for smartphone speakers, not blind cropping
          </h2>
        </div>
        <button
          type="button"
          onClick={onOpenStudio}
          className="studio-btn-primary min-h-[44px] sm:min-h-[40px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
        >
          <span>Open Ringtone Studio</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
        {[
          {
            icon: Sparkles,
            title: 'Multi-Mood Section Detection',
            desc: 'Blends lyrical meaning, percussion density, and melodic brightness to surface passages matching single or combined moods.',
          },
          {
            icon: Waves,
            title: 'Precision Waveform Trimming',
            desc: 'Visual waveform scrubbing with millimeter control over start and end timestamps plus multiple ranked candidate picks.',
          },
          {
            icon: SlidersHorizontal,
            title: 'Vocal, Backing & EQ Controls',
            desc: 'Emphasize vocals or backing instrumentation cleanly so delicate hooks cut through noisy pockets and outdoor environments.',
          },
          {
            icon: Volume2,
            title: 'Smart Fades & Loudness Mastering',
            desc: 'Built-in fade-in/fade-out envelopes and peak balancing eliminate click artifacts when rings repeat.',
          },
          {
            icon: Disc3,
            title: 'MP3, M4R & WAV Exports',
            desc: 'One-click download in 320 kbps CBR MP3 for Android, 256 kbps AAC M4R for iPhone, or uncompressed 16-bit WAV.',
          },
          {
            icon: FileAudio,
            title: 'Private Browser Clip Library',
            desc: 'Optionally keep mastered ringtones in local IndexedDB storage for instant offline replay and direct device sharing.',
          },
        ].map((feat) => {
          const Icon = feat.icon;
          return (
            <div
              key={feat.title}
              data-glass-pane
              className="studio-glass-pane rounded-2xl p-4 sm:p-5 space-y-2.5 transition-transform duration-200 hover:-translate-y-0.5"
            >
              <div className="w-9 h-9 rounded-xl bg-[var(--st-well)] border border-[var(--st-border)] flex items-center justify-center">
                <Icon className="w-4.5 h-4.5 text-[var(--st-accent-ink)]" />
              </div>
              <h3 className="text-base font-bold text-[var(--st-ink)]">{feat.title}</h3>
              <p className="text-xs sm:text-sm leading-relaxed text-[var(--st-ink-muted)]">
                {feat.desc}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  </div>
);

export const HomeLandingContent: React.FC<HomeLandingProps> = ({
  onNavigate,
  onJumpToTool,
}) => {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  return (
    <div className="w-full space-y-6 pt-3 sm:pt-4 pb-24 md:pb-16">
      {/* Compact FAQ + Direct Link to Guides Hub */}
      <section className="space-y-4 sm:space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-3 border-b border-[var(--st-border)] pb-3.5 sm:pb-4">
          <div className="space-y-1">
            <span className="font-mono text-xs uppercase tracking-wider font-semibold text-[var(--st-sky-ink)]">
              Quick Help &amp; FAQ
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-[var(--st-ink)]">
              Frequently asked questions
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="/guides"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/guides');
              }}
              className="studio-btn-secondary min-h-[42px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <span>Guides &amp; Features</span>
              <ArrowRight className="w-3.5 h-3.5 text-[var(--st-accent-ink)]" />
            </a>
            <button
              type="button"
              onClick={onJumpToTool}
              className="min-h-[42px] inline-flex items-center px-2 text-xs font-semibold text-[var(--st-accent-ink)] hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              Back to upload ↑
            </button>
          </div>
        </div>

        <div data-glass-pane className="studio-glass-pane rounded-2xl sm:rounded-3xl divide-y divide-[var(--st-divider)] overflow-hidden">
          {HOME_FAQS.map((faq, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div key={faq.question} className="px-4 sm:px-6 py-3 sm:py-4">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  className="w-full min-h-[48px] flex items-center justify-between gap-3 sm:gap-4 text-left cursor-pointer"
                >
                  <span className="text-sm sm:text-base font-semibold text-[var(--st-ink)] leading-snug">
                    {faq.question}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[var(--st-ink-muted)] shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[var(--st-accent-ink)]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="mt-2 pb-1 text-xs sm:text-sm leading-relaxed text-[var(--st-ink-muted)] pr-4 sm:pr-6">
                    {faq.answer}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
