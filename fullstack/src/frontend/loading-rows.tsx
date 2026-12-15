export function LoadingRows({ label }: { label: string }) {
  return (
    <div role="status" className="workspace-loading small muted">
      {label}
      <div className="skeleton" aria-hidden="true" />
      <div className="skeleton" aria-hidden="true" />
    </div>
  );
}
