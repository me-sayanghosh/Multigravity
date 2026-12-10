import { useState, type FormEvent } from 'react';
import { Check, Code2, Layers, Puzzle, Sparkles, Terminal } from 'lucide-react';
import { NEWSLETTER_COPY, NEWSLETTER_TOPICS } from './antigravityHomeData';

export function toggleNewsletterTopic(current: string[], topicId: string): string[] {
  if (topicId === 'all') {
    return ['all'];
  }
  const withoutAll = current.filter((id) => id !== 'all');
  const exists = withoutAll.includes(topicId);
  const next = exists ? withoutAll.filter((id) => id !== topicId) : [...withoutAll, topicId];
  return next.length === 0 ? ['all'] : next;
}

function renderTopicIcon(id: string) {
  switch (id) {
    case 'app':
      return <Layers size={14} aria-hidden="true" />;
    case 'cli':
      return <Terminal size={14} aria-hidden="true" />;
    case 'ide':
      return <Puzzle size={14} aria-hidden="true" />;
    case 'sdk':
      return <Code2 size={14} aria-hidden="true" />;
    default:
      return <Sparkles size={14} aria-hidden="true" />;
  }
}

interface NewsletterSectionProps {
  onOpenExternalUrl: (url: string) => void;
}

export function NewsletterSection({ onOpenExternalUrl }: NewsletterSectionProps) {
  const [selectedTopics, setSelectedTopics] = useState<string[]>(['all']);
  const [email, setEmail] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !accepted) return;
    setSubscribed(true);
  };

  return (
    <section
      id="newsletter"
      className="ag-newsletter-section"
      aria-label={NEWSLETTER_COPY.heading}
    >
      <div className="ag-container">
        <div className="ag-newsletter-card">
          <h2 className="ag-newsletter-heading">{NEWSLETTER_COPY.heading}</h2>
          <p className="ag-newsletter-subtitle">{NEWSLETTER_COPY.subtitle}</p>

          <div
            className="ag-newsletter-topics"
            role="group"
            aria-label={NEWSLETTER_COPY.surfaceGroupLabel}
          >
            {NEWSLETTER_TOPICS.map((topic) => {
              const active = selectedTopics.includes(topic.id);
              return (
                <button
                  key={topic.id}
                  type="button"
                  role="checkbox"
                  aria-checked={active}
                  className={`ag-topic-pill ${active ? 'ag-topic-pill--active' : ''}`}
                  onClick={() =>
                    setSelectedTopics((prev) => toggleNewsletterTopic(prev, topic.id))
                  }
                >
                  {active ? <Check size={14} aria-hidden="true" /> : renderTopicIcon(topic.id)}
                  <span>{topic.label}</span>
                </button>
              );
            })}
          </div>

          {subscribed ? (
            <div className="ag-newsletter-confirmed" role="status">
              <div className="ag-newsletter-confirmed-title">
                {NEWSLETTER_COPY.confirmedHeading}
              </div>
              <p className="ag-newsletter-confirmed-body">{NEWSLETTER_COPY.confirmedBody}</p>
              <button
                type="button"
                className="ag-btn ag-btn--secondary ag-btn--sm"
                onClick={() => {
                  setSubscribed(false);
                  setEmail('');
                  setAccepted(false);
                }}
              >
                {NEWSLETTER_COPY.unsubscribeLabel}
              </button>
            </div>
          ) : (
            <form className="ag-newsletter-form" onSubmit={handleSubmit}>
              <div className="ag-newsletter-input-wrap">
                <input
                  type="email"
                  required
                  aria-label={NEWSLETTER_COPY.emailPlaceholder}
                  placeholder={NEWSLETTER_COPY.emailPlaceholder}
                  className="ag-newsletter-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <button
                  type="submit"
                  className="ag-btn ag-btn--primary ag-btn--sm ag-newsletter-submit"
                  disabled={!email.trim() || !accepted}
                >
                  {NEWSLETTER_COPY.submitLabel}
                </button>
              </div>

              <label className="ag-newsletter-consent">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                />
                <span>
                  {NEWSLETTER_COPY.legalPrefix}{' '}
                  <button
                    type="button"
                    className="ag-inline-link"
                    onClick={() => onOpenExternalUrl(NEWSLETTER_COPY.termsHref)}
                  >
                    {NEWSLETTER_COPY.termsLabel}
                  </button>{' '}
                  and{' '}
                  <button
                    type="button"
                    className="ag-inline-link"
                    onClick={() => onOpenExternalUrl(NEWSLETTER_COPY.privacyHref)}
                  >
                    {NEWSLETTER_COPY.privacyLabel}
                  </button>
                  {NEWSLETTER_COPY.legalSuffix}
                </span>
              </label>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
