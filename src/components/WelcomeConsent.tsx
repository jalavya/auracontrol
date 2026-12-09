import type React from 'react';
import { BookOpen, ChefHat, ShieldCheck, Wrench } from 'lucide-react';
import { SAMPLE_WORKSPACES } from '../lib/sampleWorkspaces';
import type { WorkspaceCategory } from '../lib/schemas';

function categoryIcon(category: WorkspaceCategory): React.ReactElement {
  switch (category) {
    case 'cooking':
      return <ChefHat className="h-5 w-5 shrink-0" aria-hidden="true" />;
    case 'study':
      return <BookOpen className="h-5 w-5 shrink-0" aria-hidden="true" />;
    case 'repair':
    case 'custom':
      return <Wrench className="h-5 w-5 shrink-0" aria-hidden="true" />;
  }
}

export interface WelcomeConsentProps {
  onAcceptConsent: (sampleId?: string) => void;
  onOpenSettings: () => void;
}

export function WelcomeConsent({
  onAcceptConsent,
  onOpenSettings,
}: WelcomeConsentProps): React.ReactElement {
  return (
    <section
      aria-labelledby="welcome-heading"
      className="mx-auto max-w-4xl space-y-6 py-4"
    >
      <div className="aura-surface rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span
            className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold"
            style={{
              backgroundColor: 'var(--status-warn-bg)',
              color: 'var(--status-warn-text)',
            }}
          >
            Demo Mode — Offline Workspace Ready
          </span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="aura-btn-secondary min-h-11 rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
          >
            Display &amp; Accessibility Settings
          </button>
        </div>

        <div className="space-y-3">
          <h1 id="welcome-heading" className="text-2xl sm:text-3xl font-bold tracking-tight">
            Welcome to AuraControl
          </h1>
          <p className="text-base" style={{ color: 'var(--text-secondary)' }}>
            AuraControl helps you follow multi-step tasks hands-free or by keyboard and touch.
            Every input method drives the same workspace controls so no single input is ever required.
          </p>
        </div>

        <div
          className="aura-subtle rounded-xl p-4 sm:p-5 space-y-2"
          aria-labelledby="privacy-consent-heading"
        >
          <div className="flex items-center gap-2 font-semibold">
            <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h2 id="privacy-consent-heading" className="text-base font-semibold">
              Privacy &amp; Data Notice
            </h2>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            <li>
              <strong>Local workspace storage:</strong> Your step progress, edits, and
              accessibility preferences are saved locally in your browser.
            </li>
            <li>
              <strong>Camera frames never leave your device:</strong> Hand-gesture recognition runs
              entirely in your browser via MediaPipe WebAssembly when enabled.
            </li>
            <li>
              <strong>Voice &amp; Gemini AI disclosures:</strong> Browser speech recognition may
              send audio to your browser vendor when you turn listening on. Goal plans and
              confirmed step-helper questions are sent to Gemini through our server API.
            </li>
          </ul>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => {
              onAcceptConsent();
            }}
            className="aura-btn-primary min-h-11 rounded-xl px-6 py-3 text-base font-semibold cursor-pointer"
          >
            I Understand — Open Workspace
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-bold">Or jump directly into a Demo Mode sample</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {SAMPLE_WORKSPACES.map((sample) => (
            <article
              key={sample.id}
              className="aura-surface rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                    {categoryIcon(sample.category)}
                    {sample.category}
                  </span>
                  <span
                    className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--status-warn-bg)',
                      color: 'var(--status-warn-text)',
                    }}
                  >
                    Demo Mode
                  </span>
                </div>
                <h3 className="text-base font-bold">{sample.title}</h3>
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  {sample.goal}
                </p>
                <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {String(sample.steps.length)} steps
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onAcceptConsent(sample.id);
                }}
                className="aura-btn-secondary min-h-11 w-full rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
              >
                Start {sample.category} demo
              </button>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
