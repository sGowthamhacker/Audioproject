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

interface HomeLandingProps {
  onNavigate: (path: string) => void;
  onJumpToTool: () => void;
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

export const HomeHeroBanner: React.FC<{ onStartTool: () => void; onNavigate: (path: string) => void }> = ({
  onStartTool,
  onNavigate,
}) => (
  <section className="w-full pt-6 sm:pt-10 pb-6 border-b border-[var(--st-border)]">
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-end">
      <div className="lg:col-span-8 space-y-4">
        <p className="font-mono text-xs uppercase tracking-wider text-[var(--st-green-ink)]">
          Browser Audio Studio · Upload, Audio URL &amp; YouTube Mood Trimmer
        </p>
        <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[var(--st-ink)] leading-[1.08] [text-wrap:balance]">
          Turn songs and recordings you own into mood-matched ringtones
        </h1>
        <p className="text-sm sm:text-base leading-relaxed text-[var(--st-ink-muted)] max-w-2xl">
          Upload an audio file, enter a direct audio URL, or paste a YouTube link you have rights
          to customize. Ringtone Studio analyzes lyrics, musical energy, beats, and song sections to
          isolate the clearest 30-second hook for your chosen mood—then masters fades and exports
          crisp MP3, iPhone M4R, or lossless WAV files right in your browser.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={onStartTool}
            className="min-h-[46px] inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#08CB00] text-black text-xs sm:text-sm font-bold hover:brightness-110 transition-all cursor-pointer active:scale-[0.98]"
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
            className="min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-[var(--st-border-strong)] bg-[var(--st-card)] text-xs sm:text-sm font-semibold text-[var(--st-ink)] hover:border-[#08CB00]/70 transition-colors"
          >
            <span>Read Step-by-Step Guide</span>
          </a>
        </div>
      </div>

      <div className="lg:col-span-4 rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] p-5 space-y-3 text-xs">
        <div className="flex items-center justify-between border-b border-[var(--st-divider)] pb-2.5">
          <span className="text-[var(--st-ink-muted)]">Input Sources</span>
          <span className="font-mono font-semibold text-[var(--st-ink)]">File · URL · YouTube</span>
        </div>
        <div className="flex items-center justify-between border-b border-[var(--st-divider)] pb-2.5">
          <span className="text-[var(--st-ink-muted)]">Selectable Moods</span>
          <span className="font-mono font-semibold text-[var(--st-green-ink)]">7 Moods + Blending</span>
        </div>
        <div className="flex items-center justify-between border-b border-[var(--st-divider)] pb-2.5">
          <span className="text-[var(--st-ink-muted)]">Ringtone Exports</span>
          <span className="font-mono font-semibold text-[var(--st-aqua-ink)]">MP3 · M4R · WAV</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[var(--st-ink-muted)]">Rights Standard</span>
          <span className="font-mono font-semibold text-[var(--st-ink)]">Owned / Authorized</span>
        </div>
      </div>
    </div>
  </section>
);

export const HomeLandingContent: React.FC<HomeLandingProps> = ({
  onNavigate,
  onJumpToTool,
}) => {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  return (
    <div className="w-full space-y-14 sm:space-y-16 pt-4 pb-28 md:pb-16">
      {/* Who It Is For + How It Works */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] p-6 sm:p-7 space-y-4">
          <div className="flex items-center gap-2.5 text-[var(--st-sky-ink)]">
            <Users className="w-4 h-4 shrink-0" />
            <span className="font-mono text-xs uppercase tracking-wider">Who Ringtone Studio Is For</span>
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
          <ul className="space-y-2.5 text-xs sm:text-sm text-[var(--st-ink-muted)] pt-1">
            <li className="flex items-start gap-2.5">
              <span className="font-mono text-[var(--st-green-ink)] font-semibold">01.</span>
              <span>Independent artists turning original demos or chorus stems into phone tones.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="font-mono text-[var(--st-green-ink)] font-semibold">02.</span>
              <span>iPhone and Android owners converting personal WAV/FLAC collections to M4R or MP3.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="font-mono text-[var(--st-green-ink)] font-semibold">03.</span>
              <span>Podcast hosts and sound designers extracting crisp notification alerts.</span>
            </li>
          </ul>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] p-6 sm:p-7 space-y-5">
          <div className="space-y-1">
            <span className="font-mono text-xs uppercase tracking-wider text-[var(--st-green-ink)]">
              How It Works
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-[var(--st-ink)]">
              Four steps from full audio track to finished ringtone
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                className="rounded-xl border border-[var(--st-border)] bg-[var(--st-well-soft)] p-4 space-y-1.5"
              >
                <span className="font-mono text-xs font-semibold text-[var(--st-green-ink)]">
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
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[var(--st-border)] pb-4">
          <div className="space-y-1">
            <span className="font-mono text-xs uppercase tracking-wider text-[var(--st-aqua-ink)]">
              Core Capabilities
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-[var(--st-ink)]">
              Engineered for smartphone speakers, not blind cropping
            </h2>
          </div>
          <button
            type="button"
            onClick={onJumpToTool}
            className="text-xs font-semibold text-[var(--st-green-ink)] hover:underline cursor-pointer text-left sm:text-right"
          >
            Jump back to upload console ↑
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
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
                className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] p-5 space-y-2.5"
              >
                <Icon className="w-5 h-5 text-[var(--st-green-ink)]" />
                <h3 className="text-base font-bold text-[var(--st-ink)]">{feat.title}</h3>
                <p className="text-xs sm:text-sm leading-relaxed text-[var(--st-ink-muted)]">
                  {feat.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Original Guides Preview */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[var(--st-border)] pb-4">
          <div className="space-y-1">
            <span className="font-mono text-xs uppercase tracking-wider text-[var(--st-green-ink)]">
              Guides &amp; Tutorials
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-[var(--st-ink)]">
              Learn how to install &amp; master better ringtones
            </h2>
          </div>
          <a
            href="/guides"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/guides');
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--st-sky-ink)] hover:underline"
          >
            <span>View all 6 guides</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {GUIDE_PAGES.map((guide) => (
            <a
              key={guide.slug}
              href={guide.path}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(guide.path);
              }}
              className="group rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] hover:border-[#08CB00]/70 p-5 flex flex-col justify-between gap-3 transition-colors"
            >
              <div className="space-y-2">
                <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--st-ink-faint)]">
                  {guide.category} · {guide.readingTime}
                </span>
                <h3 className="text-sm sm:text-base font-bold text-[var(--st-ink)] group-hover:text-[var(--st-green-ink)] transition-colors [text-wrap:balance]">
                  {guide.headline}
                </h3>
                <p className="text-xs leading-relaxed text-[var(--st-ink-muted)]">
                  {guide.description}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--st-green-ink)]">
                <span>Read article</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </a>
          ))}
        </div>
      </section>

      {/* Expanded FAQ (9 real questions) */}
      <section className="space-y-5">
        <div className="space-y-1 border-b border-[var(--st-border)] pb-4">
          <span className="font-mono text-xs uppercase tracking-wider text-[var(--st-sky-ink)]">
            Frequently Asked Questions
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold text-[var(--st-ink)]">
            Everything you need to know before creating a ringtone
          </h2>
        </div>

        <div className="divide-y divide-[var(--st-border)] rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)]">
          {HOME_FAQS.map((faq, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div key={faq.question} className="px-5 sm:px-6 py-4">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
                >
                  <span className="text-sm sm:text-base font-semibold text-[var(--st-ink)]">
                    {faq.question}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[var(--st-ink-muted)] shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[var(--st-green-ink)]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="mt-2.5 text-xs sm:text-sm leading-relaxed text-[var(--st-ink-muted)] pr-6">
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
