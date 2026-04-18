import { useEffect, useRef } from 'react';

function Messages({ messages = [], onDismiss }) {
  const timeoutIdsRef = useRef(new Map());

  useEffect(() => {
    if (typeof onDismiss !== 'function') {
      return undefined;
    }

    const activeKeys = new Set();

    messages.forEach((message, index) => {
      const key = message.id ?? `${message.type ?? 'info'}-${index}`;

      activeKeys.add(key);

      if (timeoutIdsRef.current.has(key)) {
        return;
      }

      const timeoutId = window.setTimeout(() => {
        timeoutIdsRef.current.delete(key);
        onDismiss(key);
      }, 5000);

      timeoutIdsRef.current.set(key, timeoutId);
    });

    timeoutIdsRef.current.forEach((timeoutId, key) => {
      if (activeKeys.has(key)) {
        return;
      }

      window.clearTimeout(timeoutId);
      timeoutIdsRef.current.delete(key);
    });

    return undefined;
  }, [messages, onDismiss]);

  useEffect(() => () => {
    timeoutIdsRef.current.forEach((timeoutId) => {
      window.clearTimeout(timeoutId);
    });

    timeoutIdsRef.current.clear();
  }, []);

  if (!Array.isArray(messages) || messages.length === 0) {
    return null;
  }

  return (
    <>
      {[...messages].reverse().map((message, index) => {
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
