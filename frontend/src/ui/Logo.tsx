/** The SkillQuest mark: two chevrons climbing (the next level up), drawn in the theme's ink, beside a heavy wordmark. */
export function Logo({ size = 28, name = true }: { size?: number; name?: boolean }) {
  return (
    <span className="ui-logo">
      <svg className="ui-logo__mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <path d="M13 36 L32 17 L51 36" />
        <path d="M13 52 L32 33 L51 52" className="ui-logo__lower" />
      </svg>
      {name ? <span className="ui-logo__name">SkillQuest</span> : null}
    </span>
  );
}
