import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { PracticeDetail, TeacherTestcase } from '../../types';
import {
  formatCompactDateTimeUtc7,
  formatLanguageLabel,
  formatProblemTypeLabel,
} from '../../utils/practiceFormatters';

interface PracticeConfigurationProps {
  detail: PracticeDetail;
  lessonTitle?: string | null;
  testcases: TeacherTestcase[];
}

/**
 * Quiet secondary specification rail with thin vertical divider on wide desktop
 * and progressive disclosure on tablet/mobile viewports.
 */
export const PracticeConfiguration: React.FC<PracticeConfigurationProps> = ({
  detail,
  lessonTitle,
  testcases,
}) => {
  const sampleCount = testcases.filter(tc => tc.sample).length;
  const hiddenCount = testcases.filter(tc => !tc.sample).length;

  const listMarkup = (
    <dl className="ps-config-list">
      <div>
        <dt>Problem format</dt>
        <dd>{formatProblemTypeLabel(detail.problemType)}</dd>
      </div>
      <div>
        <dt>Languages</dt>
        <dd>{detail.allowedLanguages.map(formatLanguageLabel).join(', ')}</dd>
      </div>
      <div>
        <dt>Time limit</dt>
        <dd className="ps-mono-val">{detail.timeLimitMs} ms</dd>
      </div>
      <div>
        <dt>Memory limit</dt>
        <dd className="ps-mono-val">{detail.memoryLimitMb} MB</dd>
      </div>
      <div>
        <dt>Linked lesson</dt>
        <dd>{lessonTitle || (detail.lessonId ? detail.lessonId : 'Independent exercise')}</dd>
      </div>
      <div>
        <dt>Testcases</dt>
        <dd>
          Version {detail.testcaseVersion} · {sampleCount} visible, {hiddenCount} hidden
        </dd>
      </div>
      <div>
        <dt>Created</dt>
        <dd>{formatCompactDateTimeUtc7(detail.createdAt)}</dd>
      </div>
    </dl>
  );

  return (
    <aside className="ps-config-rail" aria-label="Exercise configuration">
      <div className="ps-config-desktop">
        <h2 className="ps-rail-heading">Configuration</h2>
        {listMarkup}
      </div>

      <details className="ps-config-mobile">
        <summary>
          <span>Configuration</span>
          <span className="ps-config-mobile-summary">
            {formatProblemTypeLabel(detail.problemType)} · {detail.timeLimitMs} ms · {detail.memoryLimitMb} MB
          </span>
          <ChevronDown size={15} aria-hidden="true" className="ps-config-chevron" />
        </summary>
        <div className="ps-config-mobile-body">{listMarkup}</div>
      </details>
    </aside>
  );
};

