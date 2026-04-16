function PageHeader({ title, subtitle = null, actions = null, className = '' }) {
  const containerClassName = [
    'd-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3 mb-4',
    className,
  ].filter(Boolean).join(' ');

  return (
    <div className={containerClassName}>
      <div>
        <h1 className="mb-1">{title}</h1>
        {subtitle ? <p className="text-muted mb-0">{subtitle}</p> : null}
      </div>
      {actions ? <div className="d-flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export default PageHeader;