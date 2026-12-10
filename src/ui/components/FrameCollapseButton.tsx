import './frame-collapse-button.css';

export interface FrameCollapseButtonProps {
  collapsed: boolean;
  memberCount: number;
  labels: {
    collapse: string;
    expand: string;
    memberCount: (count: number) => string;
  };
  onToggle: () => void;
  className?: string;
}

export function FrameCollapseButton({
  collapsed,
  memberCount,
  labels,
  onToggle,
  className,
}: FrameCollapseButtonProps) {
  const label = collapsed ? labels.expand : labels.collapse;
  return (
    <button
      aria-expanded={!collapsed}
      aria-label={label}
      className={`sb-icon-btn sb-frame-collapse-toggle${className ? ` ${className}` : ''}`}
      data-hover-tip={label}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onToggle();
      }}
      type="button"
    >
      <span aria-hidden="true" className="sb-frame-collapse-toggle-glyph">
        {collapsed ? '▸' : '▾'}
      </span>
      {collapsed && (
        <span
          aria-label={labels.memberCount(memberCount)}
          className="sb-frame-collapse-count"
          data-hover-tip={labels.memberCount(memberCount)}
        >
          {memberCount}
        </span>
      )}
    </button>
  );
}
