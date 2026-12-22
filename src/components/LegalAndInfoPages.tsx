import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Mail,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { CONTACT_EMAIL, CREATOR_PORTFOLIO_URL, GUIDE_PAGES, GuideMeta } from '../data/pagesMeta';
import { GUIDE_ARTICLES } from '../data/guidesContent';

interface NavProps {
  onNavigate: (path: string) => void;
}

const CreatorLink: React.FC<{ className?: string }> = ({ className }) => (
  <a
    href={CREATOR_PORTFOLIO_URL}
    target="_blank"
    rel="noopener noreferrer"
    className={
      className || 'font-semibold text-[var(--st-green-ink)] hover:underline transition-colors'
    }
  >
    Gowtham
  </a>
);

const PageShell: React.FC<{
  eyebrow: string;
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  onNavigate: (path: string) => void;
}> = ({ eyebrow, title, subtitle, children, onNavigate }) => (
  <article className="w-full max-w-4xl mx-auto pt-6 sm:pt-10 pb-28 md:pb-16 space-y-8">
    <header className="space-y-4 border-b border-[var(--st-border)] pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-mono text-xs uppercase tracking-wider text-[var(--st-green-ink)]">
          {eyebrow}
        </span>
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--st-ink-muted)] hover:text-[var(--st-green-ink)] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Ringtone Studio</span>
        </a>
      </div>
      <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[var(--st-ink)] [text-wrap:balance]">
        {title}
      </h1>
      {subtitle && (
        <p className="text-sm sm:text-base leading-relaxed text-[var(--st-ink-muted)] max-w-2xl">
          {subtitle}
        </p>
      )}
    </header>
    <div className="space-y-7 text-sm sm:text-[15px] leading-7 text-[var(--st-ink-muted)]">
      {children}
    </div>
  </article>
);

export const AboutPage: React.FC<NavProps> = ({ onNavigate }) => (
  <PageShell
    eyebrow="About"
    title="About Ringtone Studio"
    subtitle="Precision mood analysis and browser-based audio mastering built for musicians, creators, and everyday listeners who customize audio they own."
    onNavigate={onNavigate}
  >
    <section className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] p-5 sm:p-7 space-y-4">
      <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">What Ringtone Studio Does</h2>
      <p>
        Ringtone Studio helps you transform your own songs, instrumental stems, voice notes, and
        authorized recordings into balanced 30-second mobile ringtones. Traditional trimmers ask you
        to guess timestamps blindly on a tiny timeline. Instead, Ringtone Studio analyzes energy
        dynamics, beat drops, vocal phrasing, and lyrical mood across the full duration of your
        audio track to recommend highlights aligned with the emotional feel you choose—whether
        Motivational, Happy / Jolly, Sad, Romantic, Mass / Attitude, Energetic, or Peaceful.
      </p>
      <p>
        Once you review the recommended windows, the built-in Waveform Studio lets you drag exact
        start and end markers, apply smooth fade-in and fade-out curves, balance voice and backing
        levels, normalize output loudness for small smartphone speakers, and export directly as MP3
        (320 kbps), iPhone-ready M4R (256 kbps AAC), or uncompressed WAV.
      </p>
    </section>

    <section className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] p-5 sm:p-7 space-y-4">
      <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">
        Created by <CreatorLink />
      </h2>
      <p>
        Ringtone Studio was designed and engineered by <CreatorLink /> as an independent,
        privacy-respecting audio utility. The goal was straightforward: give people a dark, crisp,
        distraction-free studio workspace in their browser—with no account registration walls, no
        bundled adware installers, and transparent respect for audio creators’ rights.
      </p>
      <p>
        Audio decoding and waveform editing run directly inside your browser using modern Web Audio
        APIs, keeping original audio temporary while offering persistent local storage in IndexedDB
        for clips you explicitly choose to save on your own device.
      </p>
    </section>

    <section className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] p-5 sm:p-7 space-y-4">
      <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">
        Copyright-First Design &amp; Contact
      </h2>
      <p>
        Ringtone Studio only processes audio files uploaded directly by users or hosted at direct
        audio URLs that users own or have permission to customize. We do not host a public catalog
        of commercial songs and do not support ripping audio from third-party streaming services.
      </p>
      <p>
        Have feedback, feature suggestions, or questions? Reach out anytime at{' '}
        <a
          href={`mailto:${CONTACT_EMAIL}`}
          className="font-semibold text-[var(--st-green-ink)] hover:underline"
        >
          {CONTACT_EMAIL}
        </a>{' '}
        or visit our{' '}
        <a
          href="/contact"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/contact');
          }}
          className="font-semibold text-[var(--st-sky-ink)] hover:underline"
        >
          Contact page
        </a>
        .
      </p>
    </section>
  </PageShell>
);

export const ContactPage: React.FC<NavProps> = ({ onNavigate }) => {
  const [name, setName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [subject, setSubject] = useState('Ringtone Studio Inquiry');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !message.trim()) {
      setFormNotice('Please enter your name and message before composing.');
      return;
    }
    const bodyLines = [
      `Name: ${name.trim()}`,
      senderEmail.trim() ? `Reply Email: ${senderEmail.trim()}` : '',
      '',
      message.trim(),
    ]
      .filter(Boolean)
      .join('\n');

    const mailtoHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
      subject.trim() || 'Ringtone Studio Inquiry'
    )}&body=${encodeURIComponent(bodyLines)}`;

    setFormNotice(
      `Your email app should open with a draft addressed to ${CONTACT_EMAIL}. If it does not open automatically, copy the email address above and send your message directly.`
    );
    window.location.href = mailtoHref;
  };

  return (
    <PageShell
      eyebrow="Contact"
      title="Contact Ringtone Studio"
      subtitle={
        <>
          Questions, bug reports, privacy requests, or DMCA inquiries are handled directly by{' '}
          <CreatorLink />.
        </>
      }
      onNavigate={onNavigate}
    >
      <section className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <h2 className="text-base sm:text-lg font-bold text-[var(--st-ink)]">Direct Email</h2>
          <p className="text-sm text-[var(--st-ink-muted)]">
            Reach out directly for support, partnership, privacy, or copyright questions:
          </p>
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="inline-flex items-center gap-2 text-base font-mono font-semibold text-[var(--st-green-ink)] hover:underline break-all"
          >
            <Mail className="w-4 h-4 shrink-0" />
            <span>{CONTACT_EMAIL}</span>
          </a>
        </div>
        <button
          type="button"
          onClick={() => void handleCopyEmail()}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full border border-[var(--st-border-strong)] bg-[var(--st-well)] text-xs font-semibold text-[var(--st-ink)] hover:border-[#08CB00] transition-colors shrink-0 cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[var(--st-green-ink)]" />
              <span>Copied Address</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Email</span>
            </>
          )}
        </button>
      </section>

      <section className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] p-5 sm:p-7 space-y-5">
        <div className="space-y-1">
          <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">Compose a Message</h2>
          <p className="text-xs sm:text-sm text-[var(--st-ink-muted)]">
            Fill out the fields below to launch a pre-formatted email draft to {CONTACT_EMAIL}.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="contact-name" className="block text-xs font-semibold text-[var(--st-ink)]">
                Your Name
              </label>
              <input
                id="contact-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Rivera"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--st-border-strong)] bg-[var(--st-well)] text-sm text-[var(--st-ink)] placeholder:text-[var(--st-ink-faint)] focus:outline-none focus:border-[#08CB00]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="contact-email" className="block text-xs font-semibold text-[var(--st-ink)]">
                Your Email (optional)
              </label>
              <input
                id="contact-email"
                type="email"
                value={senderEmail}
                onChange={(e) => setSenderEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--st-border-strong)] bg-[var(--st-well)] text-sm text-[var(--st-ink)] placeholder:text-[var(--st-ink-faint)] focus:outline-none focus:border-[#08CB00]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="contact-subject" className="block text-xs font-semibold text-[var(--st-ink)]">
              Topic
            </label>
            <input
              id="contact-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--st-border-strong)] bg-[var(--st-well)] text-sm text-[var(--st-ink)] focus:outline-none focus:border-[#08CB00]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="contact-message" className="block text-xs font-semibold text-[var(--st-ink)]">
              Message
            </label>
            <textarea
              id="contact-message"
              required
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="How can we help?"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--st-border-strong)] bg-[var(--st-well)] text-sm text-[var(--st-ink)] placeholder:text-[var(--st-ink-faint)] focus:outline-none focus:border-[#08CB00]"
            />
          </div>

          {formNotice && (
            <p className="rounded-xl border border-[#08CB00]/40 bg-[#08CB00]/10 px-4 py-3 text-xs sm:text-sm text-[var(--st-ink)]">
              {formNotice}
            </p>
          )}

          <button
            type="submit"
            className="min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-[#08CB00] text-black text-xs sm:text-sm font-bold hover:brightness-110 transition-all cursor-pointer active:scale-[0.98]"
          >
            <Send className="w-4 h-4" />
            <span>Open Email Draft</span>
          </button>
        </form>
      </section>
    </PageShell>
  );
};

export const PrivacyPage: React.FC<NavProps> = ({ onNavigate }) => (
  <PageShell
    eyebrow="Privacy Policy"
    title="Privacy Policy"
    subtitle={`Effective Date: June 15, 2026 · Privacy Contact: ${CONTACT_EMAIL}`}
    onNavigate={onNavigate}
  >
    <section className="space-y-3">
      <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">
        1. Ephemeral Audio Processing (Not Stored or Shared)
      </h2>
      <p>
        Your audio privacy comes first. Audio files uploaded into Ringtone Studio are decoded inside
        your browser and processed solely to perform mood/section analysis and encode your requested
        ringtone download (MP3, M4R, or WAV). Source audio files and exported ringtones are{' '}
        <strong className="text-[var(--st-ink)]">not permanently archived on our servers</strong> and{' '}
        <strong className="text-[var(--st-ink)]">are never shared, published, or sold</strong> to
        third parties.
      </p>
      <p>
        When you choose "Save to Library" inside the Studio, your exported audio clip is stored
        strictly locally inside your own browser’s IndexedDB and localStorage so you can replay or
        delete it anytime on that device.
      </p>
    </section>

    <section className="space-y-3">
      <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">
        2. What Information We Collect
      </h2>
      <ul className="list-disc pl-5 space-y-2">
        <li>
          <strong className="text-[var(--st-ink)]">Technical &amp; Security Logs:</strong> Basic server
          request diagnostics (such as IP-based rate-limit counters, verification timestamps, and
          aggregate feature success counts) are processed temporarily to prevent automated abuse and
          keep the service reliable.
        </li>
        <li>
          <strong className="text-[var(--st-ink)]">Local Browser Preferences:</strong> We store theme
          choice (dark or light mode) and your local saved ringtone catalog locally in your browser.
        </li>
        <li>
          <strong className="text-[var(--st-ink)]">Voluntary Correspondence:</strong> If you email{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-[var(--st-green-ink)] hover:underline">
            {CONTACT_EMAIL}
          </a>
          , we receive your email address and message content strictly to reply to your request.
        </li>
      </ul>
    </section>

    <section className="space-y-3">
      <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">
        3. Cookies, Google AdSense &amp; Personalized Advertising Disclosure
      </h2>
      <p>
        Ringtone Studio uses cookies and similar browser storage technologies for essential site
        functionality and, where enabled, to support advertising through{' '}
        <strong className="text-[var(--st-ink)]">Google AdSense</strong>.
      </p>
      <ul className="list-disc pl-5 space-y-2">
        <li>
          Third-party vendors, including{' '}
          <strong className="text-[var(--st-ink)]">Google</strong>, use cookies to serve ads based
          on a user’s prior visits to this website or other websites across the internet.
        </li>
        <li>
          Google’s use of advertising cookies enables it and its partners to serve ads to visitors
          based on their visits to Ringtone Studio and/or other sites on the internet.
        </li>
        <li>
          Users may opt out of personalized advertising at any time by visiting{' '}
          <a
            href="https://adssettings.google.com"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[var(--st-sky-ink)] hover:underline"
          >
            Google Ads Settings (adssettings.google.com)
          </a>
          . Alternatively, you can opt out of a third-party vendor’s use of cookies for personalized
          advertising by visiting{' '}
          <a
            href="https://www.aboutads.info/choices/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[var(--st-sky-ink)] hover:underline"
          >
            aboutads.info/choices
          </a>
          .
        </li>
      </ul>
    </section>

    <section className="space-y-3">
      <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">
        4. Managing Cookies &amp; Privacy Questions
      </h2>
      <p>
        You can block or clear cookies anytime in your browser settings. Please note that clearing
        site storage will also erase any ringtones saved locally inside your browser library.
      </p>
      <p>
        For privacy inquiries, data deletion questions, or policy clarifications, please contact{' '}
        <CreatorLink /> at{' '}
        <a
          href={`mailto:${CONTACT_EMAIL}`}
          className="font-semibold text-[var(--st-green-ink)] hover:underline"
        >
          {CONTACT_EMAIL}
        </a>
        .
      </p>
    </section>
  </PageShell>
);

export const TermsPage: React.FC<NavProps> = ({ onNavigate }) => (
  <PageShell
    eyebrow="Terms of Service"
    title="Terms of Service"
    subtitle={`Last Updated: June 15, 2026 · Inquiries: ${CONTACT_EMAIL}`}
    onNavigate={onNavigate}
  >
    <section className="space-y-3">
      <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">
        1. Audio Ownership &amp; Rights Confirmation
      </h2>
      <p>
        By uploading a file or providing a direct audio URL in Ringtone Studio, you confirm that you
        are the original owner of the audio or hold valid permission or license rights from the
        rightsholder to process, trim, and export that audio for ringtone creation.
      </p>
      <p>
        <strong className="text-[var(--st-ink)]">
          No Copyrighted Music Downloads or Piracy:
        </strong>{' '}
        You may not use Ringtone Studio to bypass technical protections, rip commercial songs from
        streaming services, or process copyrighted music without proper rights or authorization.
      </p>
    </section>

    <section className="space-y-3">
      <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">2. Acceptable Use</h2>
      <ul className="list-disc pl-5 space-y-2">
        <li>Do not attempt to bypass security checks, rate limits, or API protections.</li>
        <li>
          Do not submit URLs pointing to private networks, malicious executables, or unauthorized
          third-party media streams.
        </li>
        <li>
          Do not upload unlawful, abusive, or infringing content, or use automated scrapers to
          exhaust server transcoding or analysis capacity.
        </li>
      </ul>
    </section>

    <section className="space-y-3">
      <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">
        3. Intellectual Property of the Service
      </h2>
      <p>
        You retain 100% of whatever rights you hold in audio you upload and ringtones you export.
        The Ringtone Studio interface design, source code, branding, and original editorial guides
        remain the property of Ringtone Studio (<CreatorLink />).
      </p>
    </section>

    <section className="space-y-3">
      <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">
        4. Disclaimer of Warranties &amp; Limitation of Liability
      </h2>
      <p>
        Ringtone Studio is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis
        without warranties of any kind, whether express or implied, including uninterrupted uptime or
        compatibility with every device model. Always maintain backups of important original audio
        masters. To the maximum extent permitted by law, Ringtone Studio and its creator shall not
        be liable for indirect, incidental, or consequential damages resulting from use of the
        service.
      </p>
    </section>

    <section className="space-y-3">
      <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">5. Contact</h2>
      <p>
        Questions about these Terms of Service may be sent to{' '}
        <a
          href={`mailto:${CONTACT_EMAIL}`}
          className="font-semibold text-[var(--st-green-ink)] hover:underline"
        >
          {CONTACT_EMAIL}
        </a>
        .
      </p>
    </section>
  </PageShell>
);

export const DmcaPage: React.FC<NavProps> = ({ onNavigate }) => (
  <PageShell
    eyebrow="Copyright & DMCA"
    title="Copyright & DMCA Notice Policy"
    subtitle={`Designated Agent Contact: ${CONTACT_EMAIL}`}
    onNavigate={onNavigate}
  >
    <section className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] p-5 sm:p-6 flex items-start gap-3.5">
      <ShieldCheck className="w-5 h-5 text-[var(--st-green-ink)] shrink-0 mt-0.5" />
      <p className="text-sm text-[var(--st-ink-muted)] leading-relaxed">
        Ringtone Studio respects intellectual property rights. We require all users to confirm audio
        ownership or usage permission before processing files, and we do not maintain a public audio
        catalog or host uploaded user tracks permanently.
      </p>
    </section>

    <section className="space-y-3">
      <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">
        Submitting a Copyright Removal or Takedown Request
      </h2>
      <p>
        If you are a copyright owner (or authorized agent) and believe any page, guide text, cached
        metadata, or accessible resource associated with Ringtone Studio infringes your copyright,
        please email{' '}
        <a
          href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('DMCA Takedown Notice – Ringtone Studio')}`}
          className="font-semibold text-[var(--st-green-ink)] hover:underline"
        >
          {CONTACT_EMAIL}
        </a>{' '}
        with the following details:
      </p>
      <ul className="list-disc pl-5 space-y-2">
        <li>Your full legal name, organization (if applicable), and direct contact email or phone.</li>
        <li>
          Clear identification of the copyrighted work claimed to have been infringed (or a
          representative list if multiple works apply).
        </li>
        <li>
          Exact URL(s) or technical details identifying where the disputed material appears so we can
          locate and review it promptly.
        </li>
        <li>
          A statement that you have a good-faith belief that the disputed use is not authorized by the
          copyright owner, its agent, or the law.
        </li>
        <li>
          A statement that the information in your notice is accurate and, under penalty of perjury,
          that you are the copyright owner or authorized to act on the owner’s behalf, accompanied
          by your physical or electronic signature.
        </li>
      </ul>
    </section>

    <section className="space-y-3">
      <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">Response &amp; Resolution</h2>
      <p>
        Complete notices sent to{' '}
        <a
          href={`mailto:${CONTACT_EMAIL}`}
          className="font-semibold text-[var(--st-green-ink)] hover:underline"
        >
          {CONTACT_EMAIL}
        </a>{' '}
        are reviewed promptly. Valid claims result in immediate removal or disabling of the
        identified material or URL reference.
      </p>
    </section>
  </PageShell>
);

export const GuidesIndexPage: React.FC<NavProps> = ({ onNavigate }) => (
  <PageShell
    eyebrow="Guides & Tutorials"
    title="Ringtone Creation & Device Setup Guides"
    subtitle="Practical, original tutorials covering custom Android and iPhone ringtones, audio format trade-offs, hook selection, and copyright-safe editing."
    onNavigate={onNavigate}
  >
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {GUIDE_PAGES.map((guide, index) => (
        <a
          key={guide.slug}
          href={guide.path}
          onClick={(e) => {
            e.preventDefault();
            onNavigate(guide.path);
          }}
          className="group rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] hover:border-[#08CB00]/70 p-5 sm:p-6 flex flex-col justify-between gap-4 transition-colors"
        >
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-mono text-[var(--st-ink-faint)]">
              <span>0{index + 1}. {guide.category}</span>
              <span>{guide.readingTime}</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-[var(--st-ink)] group-hover:text-[var(--st-green-ink)] transition-colors [text-wrap:balance]">
              {guide.headline}
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed text-[var(--st-ink-muted)]">
              {guide.description}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--st-green-ink)]">
            <span>Read full guide</span>
            <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </a>
      ))}
    </div>
  </PageShell>
);

export const GuideArticlePage: React.FC<NavProps & { guide: GuideMeta }> = ({
  guide,
  onNavigate,
}) => {
  const article = GUIDE_ARTICLES[guide.slug];
  const otherGuides = GUIDE_PAGES.filter((g) => g.slug !== guide.slug);

  return (
    <PageShell
      eyebrow={`${guide.category} · ${guide.readingTime}`}
      title={guide.headline}
      subtitle={guide.description}
      onNavigate={onNavigate}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[var(--st-ink-faint)]">
        <span>
          By <CreatorLink /> · Updated {guide.updatedAt}
        </span>
        <a
          href="/guides"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/guides');
          }}
          className="inline-flex items-center gap-1 text-[var(--st-sky-ink)] hover:underline"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>All Guides</span>
        </a>
      </div>

      {article && (
        <>
          <div className="rounded-2xl border border-[#08CB00]/35 bg-[#08CB00]/8 p-5 space-y-2">
            <p className="text-xs font-mono uppercase tracking-wider text-[var(--st-green-ink)]">
              Key Takeaway
            </p>
            <p className="text-sm text-[var(--st-ink)] leading-relaxed">{article.keyTakeaway}</p>
          </div>

          <p className="text-base leading-relaxed text-[var(--st-ink)]">{article.intro}</p>

          {article.sections.map((section) => (
            <section key={section.heading} className="space-y-3 pt-2">
              <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)] [text-wrap:balance]">
                {section.heading}
              </h2>
              {section.paragraphs.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
              {section.bullets && (
                <ul className="list-disc pl-5 space-y-2 text-[var(--st-ink)]/90">
                  {section.bullets.map((b, idx) => (
                    <li key={idx}>{b}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </>
      )}

      <section className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--st-ink)]">Ready to create yours?</h2>
            <p className="text-xs sm:text-sm text-[var(--st-ink-muted)]">
              Open Ringtone Studio with an audio file you own to test mood highlighting and 320 kbps
              MP3 / M4R export.
            </p>
          </div>
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-full bg-[#08CB00] text-black text-xs font-bold hover:brightness-110 transition-all whitespace-nowrap shrink-0"
          >
            <span>Open Studio Tool</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </section>

      <section className="pt-4 border-t border-[var(--st-border)] space-y-3">
        <h3 className="text-sm font-bold text-[var(--st-ink)]">More Guides</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {otherGuides.map((other) => (
            <a
              key={other.slug}
              href={other.path}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(other.path);
              }}
              className="rounded-xl border border-[var(--st-border)] bg-[var(--st-card)] hover:border-[#08CB00]/60 p-3.5 text-xs sm:text-sm font-semibold text-[var(--st-ink)] hover:text-[var(--st-green-ink)] transition-colors"
            >
              {other.headline}
            </a>
          ))}
        </div>
      </section>
    </PageShell>
  );
};

export const NotFoundPage: React.FC<NavProps & { attemptedPath: string }> = ({
  attemptedPath,
  onNavigate,
}) => (
  <section className="w-full max-w-2xl mx-auto pt-12 sm:pt-20 pb-28 md:pb-20 text-center space-y-6">
    <p className="font-mono text-sm font-semibold text-[var(--st-amber-ink)]">404 · Not Found</p>
    <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[var(--st-ink)]">
      This page could not be found
    </h1>
    <p className="text-sm sm:text-base text-[var(--st-ink-muted)] leading-relaxed">
      No page exists at{' '}
      <code className="px-2 py-0.5 rounded bg-[var(--st-well)] border border-[var(--st-border)] text-xs font-mono text-[var(--st-ink)]">
        {attemptedPath}
      </code>
      . Check the web address or jump back to one of the main Ringtone Studio pages below.
    </p>

    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
      <a
        href="/"
        onClick={(e) => {
          e.preventDefault();
          onNavigate('/');
        }}
        className="min-h-[44px] inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#08CB00] text-black text-xs sm:text-sm font-bold hover:brightness-110 transition-all"
      >
        <span>Go to Homepage</span>
      </a>
      <a
        href="/guides"
        onClick={(e) => {
          e.preventDefault();
          onNavigate('/guides');
        }}
        className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-[var(--st-border-strong)] bg-[var(--st-card)] text-xs sm:text-sm font-semibold text-[var(--st-ink)] hover:border-[#08CB00]/60 transition-colors"
      >
        <span>Browse Guides</span>
      </a>
      <a
        href="/contact"
        onClick={(e) => {
          e.preventDefault();
          onNavigate('/contact');
        }}
        className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-[var(--st-border-strong)] bg-[var(--st-card)] text-xs sm:text-sm font-semibold text-[var(--st-ink)] hover:border-[#08CB00]/60 transition-colors"
      >
        <span>Contact Support</span>
      </a>
    </div>
  </section>
);
