import type { ClassroomSection } from '../navigation/classroomNavigation';

export interface ClassroomSectionSkeletonProps {
  section: ClassroomSection;
}

const ROW_WIDTHS: ReadonlyArray<{ primary: string; secondary: string }> = [
  { primary: 'classroom-section-skeleton-line--long', secondary: 'classroom-section-skeleton-line--short' },
  { primary: 'classroom-section-skeleton-line--medium', secondary: 'classroom-section-skeleton-line--short' },
  { primary: 'classroom-section-skeleton-line--long', secondary: 'classroom-section-skeleton-line--medium' },
];

/** Calm in-shell placeholder rendered during in-classroom section chunk switches. */
export function ClassroomSectionSkeleton({ section }: ClassroomSectionSkeletonProps) {
  return (
    <div
      className="classroom-section-skeleton"
      role="status"
      aria-busy="true"
      aria-label="Loading section"
      data-section={section}
    >
      <div className="classroom-section-skeleton-header" aria-hidden="true">
        <div className="classroom-section-skeleton-copy">
          <span className="classroom-section-skeleton-title" />
          <span className="classroom-section-skeleton-subtitle" />
        </div>
        <span className="classroom-section-skeleton-action" />
      </div>
      <div className="classroom-section-skeleton-list" aria-hidden="true">
        {ROW_WIDTHS.map((widths, index) => (
          <div key={index} className="classroom-section-skeleton-card">
            <div className="classroom-section-skeleton-copy">
              <span className={`classroom-section-skeleton-line ${widths.primary}`} />
              <span className={`classroom-section-skeleton-line ${widths.secondary}`} />
            </div>
            <span className="classroom-section-skeleton-pill" />
          </div>
        ))}
      </div>
    </div>
  );
}
