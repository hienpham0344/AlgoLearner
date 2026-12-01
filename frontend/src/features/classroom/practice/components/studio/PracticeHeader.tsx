import React from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';

interface BreadcrumbSegment {
  label: string;
  to?: string;
}

interface PracticeHeaderProps {
  breadcrumbs?: BreadcrumbSegment[];
  title: string;
  description?: string;
  actions?: React.ReactNode;
  decorativeWave?: boolean;
}

/**
 * Editorial page header with typography anchor, optional restrained monochrome dot-wave
 * texture tucked behind right-side space, and single-row primary CTA alignment.
 */
export const PracticeHeader: React.FC<PracticeHeaderProps> = ({
  breadcrumbs = [],
  title,
  description,
  actions,
  decorativeWave = false,
}) => (
  <header className="ps-page-header" data-wave={decorativeWave ? 'true' : 'false'}>
    {decorativeWave && (
      <svg
        className="ps-hero-wave"
        aria-hidden="true"
        viewBox="0 0 640 140"
        fill="none"
        preserveAspectRatio="none"
      >
        <defs>
          <pattern id="ps-dot-matrix" width="12" height="12" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.05" fill="currentColor" />
          </pattern>
        </defs>
        <path
          d="M0 110 C 120 45, 240 135, 360 72 C 470 15, 560 95, 640 36 L 640 140 L 0 140 Z"
          fill="url(#ps-dot-matrix)"
        />
      </svg>
    )}

    <div className="ps-page-header-main">
      {breadcrumbs.length > 0 && (
        <nav className="ps-crumb-trail" aria-label="Section navigation">
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={`${crumb.label}-${idx}`}>
              {idx > 0 && <ChevronRight size={13} aria-hidden="true" className="ps-crumb-sep" />}
              {crumb.to ? (
                <Link to={crumb.to} className="ps-crumb-link">
                  {crumb.label}
                </Link>
              ) : (
                <span className="ps-crumb-current">{crumb.label}</span>
              )}
            </React.Fragment>
          ))}
        </nav>
      )}
      <h1 className="ps-page-title">{title}</h1>
      {description && <p className="ps-page-description">{description}</p>}
    </div>

    {actions && <div className="ps-page-actions">{actions}</div>}
  </header>
);
