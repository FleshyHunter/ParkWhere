import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import BrowserTitle from '../components/BrowserTitle';
import PageHeader from '../components/PageHeader';
import authTokenStore from '../services/authTokenStore';
import userService from '../services/userService';

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

function parsePositiveInt(value, fallback) {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function clampLimit(value) {
    return Math.min(parsePositiveInt(value, DEFAULT_LIMIT), MAX_LIMIT);
}

function getPaginationWindow(currentPage, totalPages) {
    const startPage = Math.max(1, currentPage - 2);
    const endPage = Math.min(totalPages, currentPage + 2);
    return Array.from({ length: endPage - startPage + 1 }, (_, index) => startPage + index);
}

function formatDateTime(value) {
    if (!value) {
        return 'Not available';
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return 'Not available';
    }

    return new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date);
}

function NotificationHistoryPage({ onAddMessage }) {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [notifications, setNotifications] = useState([]);
    const [pagination, setPagination] = useState({
        page: 1,
        limit: DEFAULT_LIMIT,
        totalPages: 1,
        totalRecords: 0,
        hasPrev: false,
        hasNext: false,
    });
    const [isLoading, setIsLoading] = useState(true);
    const [errorMessage, setErrorMessage] = useState('');
    const [limitInput, setLimitInput] = useState(String(DEFAULT_LIMIT));

    const page = parsePositiveInt(searchParams.get('page'), 1);
    const limit = clampLimit(searchParams.get('limit'));

    useEffect(() => {
        setLimitInput(String(limit));
    }, [limit]);

    useEffect(() => {
        let isActive = true;

        const loadHistory = async () => {
            try {
                if (!authTokenStore.hasAuthSession()) {
                    const session = await userService.hydrateAuthSession();

                    if (!isActive) {
                        return;
                    }

                    if (!session?.user) {
                        onAddMessage?.({
                            type: 'warning',
                            title: 'Not logged in',
                            content: 'Please login to view your notification history.',
                        });
                        navigate('/', { replace: true });
                        return;
                    }
                }

                setIsLoading(true);
                const data = await userService.getNotificationHistory({ page, limit });

                if (!isActive) {
                    return;
                }

                setNotifications(data?.notifications || []);
                setPagination(data?.pagination || {
                    page,
                    limit,
                    totalPages: 1,
                    totalRecords: 0,
                    hasPrev: false,
                    hasNext: false,
                });

                if (data?.pagination?.page && data.pagination.page !== page) {
                    const nextParams = new URLSearchParams(searchParams);
                    nextParams.set('page', String(data.pagination.page));
                    setSearchParams(nextParams, { replace: true });
                }

                setErrorMessage('');
            } catch (error) {
                if (!isActive) {
                    return;
                }

                if (error instanceof Error && error.message === 'Unauthorized') {
                    onAddMessage?.({
                        type: 'warning',
                        title: 'Session expired',
                        content: 'Please login again to view your notification history.',
                    });
                    navigate('/', { replace: true });
                    return;
                }

                setErrorMessage(error instanceof Error ? error.message : 'Unable to load notification history right now.');
            } finally {
                if (isActive) {
                    setIsLoading(false);
                }
            }
        };

        loadHistory();

        return () => {
            isActive = false;
        };
    }, [limit, navigate, onAddMessage, page, searchParams, setSearchParams]);

    const updateQueryParams = (updates, options = {}) => {
        const nextParams = new URLSearchParams(searchParams);

        Object.entries(updates).forEach(([key, value]) => {
            if (value === undefined || value === null || `${value}`.trim() === '') {
                nextParams.delete(key);
            } else {
                nextParams.set(key, `${value}`);
            }
        });

        setSearchParams(nextParams, options);
    };

    const handleLimitSubmit = (event) => {
        event.preventDefault();
        updateQueryParams({ limit: clampLimit(limitInput), page: 1 });
    };

    const handleNotificationLinkClick = (event, notification) => {
        const destination = typeof notification?.url === 'string' ? notification.url.trim() : '';

        if (!destination) {
            event.preventDefault();
            return;
        }
    };

    const handleReadStateToggle = async (notification) => {
        const nextReadState = !(notification.isRead || notification.readAt);

        try {
            const response = await userService.setNotificationReadState(notification.id, nextReadState);
            const updatedNotification = response?.notification;

            setNotifications((currentNotifications) => currentNotifications.map((currentNotification) => {
                if (currentNotification.id !== notification.id) {
                    return currentNotification;
                }

                return {
                    ...currentNotification,
                    ...(updatedNotification || {}),
                    isRead: nextReadState,
                    readAt: nextReadState
                        ? (updatedNotification?.readAt || new Date().toISOString())
                        : null,
                };
            }));
        } catch (error) {
            onAddMessage?.({
                type: 'warning',
                title: 'Notification status not updated',
                content: error instanceof Error ? error.message : 'Unable to update the notification read state right now.',
            });
        }
    };

    const paginationPages = getPaginationWindow(pagination.page, pagination.totalPages);

    if (isLoading) {
        return (
            <div className="container py-5">
                <div className="text-center">
                    <div className="spinner-border text-primary" role="status">
                        <span className="visually-hidden">Loading...</span>
                    </div>
                    <p className="mt-3 text-muted">Loading notification history...</p>
                </div>
            </div>
        );
    }

    if (errorMessage) {
        return (
            <div className="container py-5">
                <div className="alert alert-danger d-flex align-items-center" role="alert">
                    <i className="bi bi-exclamation-triangle-fill me-2"></i>
                    <div>
                        <strong>Error:</strong> {errorMessage}
                    </div>
                </div>
                <button className="btn btn-primary" onClick={() => window.location.reload()}>
                    <i className="bi bi-arrow-clockwise me-2"></i>
                    Retry
                </button>
            </div>
        );
    }

    return (
        <>
            <BrowserTitle title="Notification History" />
            <div className="container py-4">
                <PageHeader
                    title="Notification History"
                    subtitle="View each notification message, when it was sent, and open its destination URL."
                    actions={(
                        <button className="btn btn-outline-secondary" onClick={() => navigate('/updateprofile')}>
                            <i className="bi bi-person me-2"></i>
                            Back to Profile
                        </button>
                    )}
                    className="mb-4"
                />

                <div className="card border-0 shadow-sm mb-4">
                    <div className="card-body d-flex flex-column flex-lg-row justify-content-between align-items-lg-center gap-3">
                        <div>
                            <h5 className="mb-1">Sent notifications</h5>
                            <p className="text-muted mb-0 small">Use the button on each notification to mark it as read or unread.</p>
                        </div>
                        <form className="d-flex gap-2 align-items-center" onSubmit={handleLimitSubmit}>
                            <label className="form-label mb-0 small text-muted" htmlFor="notification-history-limit">Rows</label>
                            <input
                                id="notification-history-limit"
                                type="number"
                                min="1"
                                max={String(MAX_LIMIT)}
                                className="form-control form-control-sm"
                                style={{ width: '90px' }}
                                value={limitInput}
                                onChange={(event) => setLimitInput(event.target.value)}
                            />
                            <button type="submit" className="btn btn-sm btn-outline-secondary">Apply</button>
                        </form>
                    </div>
                </div>

                {notifications.length === 0 ? (
                    <div className="card border-0 shadow-sm">
                        <div className="card-body py-5 text-center text-muted">
                            <i className="bi bi-bell-slash fs-1 d-block mb-3"></i>
                            <h5 className="mb-2">No sent notifications yet</h5>
                            <p className="mb-0">Send a test push notification from your profile page to start building a sent history.</p>
                        </div>
                    </div>
                ) : (
                    <div className="card border-0 shadow-sm">
                        <div className="table-responsive">
                            <table className="table align-middle mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th scope="col">Notification content</th>
                                        <th scope="col">Date sent</th>
                                        <th scope="col">URL</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {notifications.map((notification) => {
                                        const hasUrl = typeof notification.url === 'string' && notification.url.trim() !== '';
                                        const isRead = notification.isRead || notification.readAt;
                                        const readBadgeClass = isRead ? 'bg-secondary' : 'bg-warning text-dark';
                                        const readLabel = isRead ? 'Read' : 'Unread';

                                        return (
                                            <tr key={notification.id}>
                                                <td>
                                                    <div className="d-flex flex-column gap-2">
                                                        <span className={`badge align-self-start ${readBadgeClass}`}>{readLabel}</span>
                                                        <div className="fw-semibold">{notification.title}</div>
                                                        <div className="text-muted small">{notification.body}</div>
                                                    </div>
                                                </td>
                                                <td className="small text-muted">{formatDateTime(notification.sentAt)}</td>
                                                <td>
                                                    {hasUrl ? (
                                                        <div className="d-flex flex-column align-items-start gap-2">
                                                            <a
                                                                href={notification.url}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="btn btn-sm btn-outline-primary"
                                                                onClick={(event) => handleNotificationLinkClick(event, notification)}
                                                            >
                                                                Open link
                                                            </a>
                                                            <button
                                                                type="button"
                                                                className={`btn btn-sm ${isRead ? 'btn-outline-warning' : 'btn-outline-success'}`}
                                                                onClick={() => handleReadStateToggle(notification)}
                                                            >
                                                                Mark as {isRead ? 'unread' : 'read'}
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <div className="d-flex flex-column align-items-start gap-2">
                                                            <span className="text-muted small">No URL available</span>
                                                            <button
                                                                type="button"
                                                                className={`btn btn-sm ${isRead ? 'btn-outline-warning' : 'btn-outline-success'}`}
                                                                onClick={() => handleReadStateToggle(notification)}
                                                            >
                                                                Mark as {isRead ? 'unread' : 'read'}
                                                            </button>
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {pagination.totalPages > 1 && (
                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mt-4">
                        <div className="text-muted small">
                            Showing page {pagination.page} of {pagination.totalPages} ({pagination.totalRecords} notifications)
                        </div>
                        <div className="btn-group" role="group" aria-label="Notification history pagination">
                            <button
                                type="button"
                                className="btn btn-outline-secondary"
                                disabled={!pagination.hasPrev}
                                onClick={() => updateQueryParams({ page: pagination.page - 1 })}
                            >
                                Previous
                            </button>
                            {paginationPages.map((paginationPage) => (
                                <button
                                    key={paginationPage}
                                    type="button"
                                    className={`btn ${paginationPage === pagination.page ? 'btn-primary' : 'btn-outline-secondary'}`}
                                    onClick={() => updateQueryParams({ page: paginationPage })}
                                >
                                    {paginationPage}
                                </button>
                            ))}
                            <button
                                type="button"
                                className="btn btn-outline-secondary"
                                disabled={!pagination.hasNext}
                                onClick={() => updateQueryParams({ page: pagination.page + 1 })}
                            >
                                Next
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </>
    );
}

export default NotificationHistoryPage;