function Messages({ messages = [], onDismiss }) {
  if (!Array.isArray(messages) || messages.length === 0) {
    return null;
  }

  return (
    <>
      {messages.map((message, index) => {
        const key = message.id ?? `${message.type ?? 'info'}-${index}`;
        const type = message.type ?? 'info';
        const canBeDismissed = Boolean(message.canBeDismissed);

        const alertClassName = [
          'alert',
          `alert-${type}`,
          canBeDismissed ? 'alert-dismissible' : '',
          'fade',
          'show',
          index === messages.length - 1 ? 'mb-0' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <div key={key} className={alertClassName} role="alert">
            {message.icon && <i className={`${message.icon} me-2`}></i>}
            {message.title && <strong className="me-2">{message.title}</strong>}
            {message.content && <span>{message.content}</span>}
            {canBeDismissed && (
              <button
                type="button"
                className="btn-close"
                aria-label="Close"
                data-bs-dismiss={onDismiss ? undefined : 'alert'}
                onClick={onDismiss ? () => onDismiss(key) : undefined}
              ></button>
            )}
          </div>
        );
      })}
    </>
  );
}

export default Messages;
