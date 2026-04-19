import { useCallback, useEffect, useMemo, useState } from 'react';
import userService from '../../services/userService';

const DISMISS_STORAGE_KEY = 'parkwhere-push-notifications-dismissed';
const SERVICE_WORKER_URL = '/push-notifications-sw.js';
export const PUSH_NOTIFICATION_EVENT_NAME = 'parkwhere:push-notification';
export const USER_LOGIN_EVENT_NAME = 'parkwhere:user-login';
export const PUSH_SUBSCRIPTION_CHANGED_EVENT_NAME = 'parkwhere:push-subscription-changed';
export const OPEN_LOGIN_MODAL_EVENT_NAME = 'parkwhere:open-login-modal';
const PUSH_NOTIFICATION_MESSAGE_ID = 'parkwhere-push-notification-message';

function canUseLocalStorage() {
    return typeof window !== 'undefined' && Boolean(window.localStorage);
}

function readDismissedState() {
    if (!canUseLocalStorage()) {
        return false;
    }

    return window.localStorage.getItem(DISMISS_STORAGE_KEY) === 'true';
}

function writeDismissedState(value) {
    if (!canUseLocalStorage()) {
        return;
    }

    if (value) {
        window.localStorage.setItem(DISMISS_STORAGE_KEY, 'true');
        return;
    }

    window.localStorage.removeItem(DISMISS_STORAGE_KEY);
}

function decodeBase64Url(value) {
    const normalizedValue = value.replace(/-/g, '+').replace(/_/g, '/');
    const padding = '='.repeat((4 - (normalizedValue.length % 4)) % 4);
    const decodedValue = window.atob(`${normalizedValue}${padding}`);
    const output = new Uint8Array(decodedValue.length);

    for (let index = 0; index < decodedValue.length; index += 1) {
        output[index] = decodedValue.charCodeAt(index);
    }

    return output;
}

function buildNotificationOptions(notification) {
    return {
        body: notification.body || 'You have a new parking update.',
        icon: notification.icon || '/favicon.ico',
        badge: notification.badge || '/favicon.ico',
        tag: notification.tag || 'parkwhere-notification',
        data: {
            notificationId: notification.notificationId || null,
            url: notification.url || '/',
        },
    };
}

function readBrowserNotificationPermission() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
        return 'default';
    }

    return Notification.permission;
}

function PushNotifications({ onAddMessage, onDismissMessage, renderInline = false }) {
    const publicKey = import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY?.trim() || '';
    const [isSupported, setIsSupported] = useState(false);
    const [isSecureContextReady, setIsSecureContextReady] = useState(true);
    const [permission, setPermission] = useState('default');
    const [hasPushManager, setHasPushManager] = useState(false);
    const [registration, setRegistration] = useState(null);
    const [hasSubscription, setHasSubscription] = useState(false);
    const [isInitializing, setIsInitializing] = useState(true);
    const [isRequestingPermission, setIsRequestingPermission] = useState(false);
    const [isSendingTest, setIsSendingTest] = useState(false);
    const [isSchedulingTest, setIsSchedulingTest] = useState(false);
    const [isUnsubscribing, setIsUnsubscribing] = useState(false);
    const [isDismissed, setIsDismissed] = useState(readDismissedState);
    const [errorMessage, setErrorMessage] = useState('');

    const persistSubscription = useCallback(async (subscription) => {
        if (!subscription) {
            return false;
        }

        await userService.savePushSubscription(subscription.toJSON ? subscription.toJSON() : subscription);
        window.dispatchEvent(new CustomEvent(PUSH_SUBSCRIPTION_CHANGED_EVENT_NAME));
        return true;
    }, []);

    const removeStoredSubscription = useCallback(async (endpoint) => {
        if (!endpoint) {
            return false;
        }

        await userService.deletePushSubscription(endpoint);
        window.dispatchEvent(new CustomEvent(PUSH_SUBSCRIPTION_CHANGED_EVENT_NAME));
        return true;
    }, []);

    const resetDismissedState = useCallback(() => {
        writeDismissedState(false);
        setIsDismissed(false);
    }, []);

    const dismissPromptMessage = useCallback(() => {
        onDismissMessage?.(PUSH_NOTIFICATION_MESSAGE_ID);
    }, [onDismissMessage]);

    const unsubscribeFromPush = useCallback(async ({ notifyUser = true } = {}) => {
        if (!registration) {
            return false;
        }

        const existingSubscription = await registration.pushManager.getSubscription();
        if (!existingSubscription) {
            setHasSubscription(false);
            return false;
        }

        const endpoint = existingSubscription.endpoint;

        await removeStoredSubscription(endpoint);
        await existingSubscription.unsubscribe();
        setHasSubscription(false);
        resetDismissedState();

        if (notifyUser) {
            onAddMessage?.({
                type: 'info',
                title: 'Push notifications disabled',
                content: 'This browser subscription has been removed.',
            });
        }

        return true;
    }, [onAddMessage, registration, removeStoredSubscription, resetDismissedState]);

    useEffect(() => {
        let isMounted = true;

        const initialize = async () => {
            if (typeof window === 'undefined') {
                return;
            }

            const notificationSupport = 'Notification' in window;
            const serviceWorkerSupport = 'serviceWorker' in navigator;
            const pushManagerSupport = 'PushManager' in window;
            const secureContextSupport = window.isSecureContext;

            if (!isMounted) {
                return;
            }

            setIsSupported(notificationSupport && serviceWorkerSupport);
            setHasPushManager(pushManagerSupport);
            setIsSecureContextReady(secureContextSupport);
            setPermission(notificationSupport ? Notification.permission : 'default');

            if (!notificationSupport || !serviceWorkerSupport || !secureContextSupport) {
                setIsInitializing(false);
                return;
            }

            try {
                const existingRegistration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_URL)
                    || await navigator.serviceWorker.getRegistration('/');
                const serviceWorkerRegistration = existingRegistration || await navigator.serviceWorker.register(SERVICE_WORKER_URL);
                const readyRegistration = await navigator.serviceWorker.ready;
                const activeRegistration = readyRegistration || serviceWorkerRegistration;
                const existingSubscription = pushManagerSupport
                    ? await activeRegistration.pushManager.getSubscription()
                    : null;

                if (!isMounted) {
                    return;
                }

                setRegistration(activeRegistration);
                setHasSubscription(Boolean(existingSubscription));

                if (existingSubscription) {
                    persistSubscription(existingSubscription).catch(() => {});
                }
            } catch (error) {
                if (!isMounted) {
                    return;
                }

                setErrorMessage(error instanceof Error ? error.message : 'Unable to register the notifications service worker.');
            } finally {
                if (isMounted) {
                    setIsInitializing(false);
                }
            }
        };

        initialize();

        return () => {
            isMounted = false;
        };
    }, [persistSubscription]);

    useEffect(() => {
        if (typeof window === 'undefined' || !registration || !hasPushManager) {
            return undefined;
        }

        const handleUserLogin = async () => {
            try {
                const existingSubscription = await registration.pushManager.getSubscription();
                if (existingSubscription) {
                    await persistSubscription(existingSubscription);
                }
            } catch {
                // Silently ignore — subscription re-persist is best-effort on login.
            }
        };

        window.addEventListener(USER_LOGIN_EVENT_NAME, handleUserLogin);

        return () => {
            window.removeEventListener(USER_LOGIN_EVENT_NAME, handleUserLogin);
        };
    }, [hasPushManager, persistSubscription, registration]);

    useEffect(() => {
        if (typeof window === 'undefined' || !('Notification' in window)) {
            return undefined;
        }

        let isMounted = true;

        const syncPermissionState = async () => {
            const nextPermission = readBrowserNotificationPermission();

            if (!isMounted) {
                return;
            }

            setPermission((currentPermission) => currentPermission === nextPermission ? currentPermission : nextPermission);

            if (nextPermission !== 'granted') {
                writeDismissedState(false);
                setIsDismissed(false);
            }

            if (!registration || !hasPushManager) {
                if (nextPermission !== 'granted') {
                    setHasSubscription(false);
                }
                return;
            }

            try {
                const existingSubscription = await registration.pushManager.getSubscription();

                if (nextPermission !== 'granted' && existingSubscription) {
                    await removeStoredSubscription(existingSubscription.endpoint);
                    await existingSubscription.unsubscribe();
                }

                if (!isMounted) {
                    return;
                }

                setHasSubscription(Boolean(existingSubscription));
            } catch {
                if (!isMounted) {
                    return;
                }

                setHasSubscription(false);
            }
        };

        syncPermissionState();

        const permissionStatus = navigator.permissions && typeof navigator.permissions.query === 'function'
            ? navigator.permissions.query({ name: 'notifications' })
            : null;

        let resolvedPermissionStatus = null;
        let intervalId = null;

        permissionStatus
            ?.then((status) => {
                if (!isMounted) {
                    return;
                }

                resolvedPermissionStatus = status;
                status.addEventListener('change', syncPermissionState);
            })
            .catch(() => {
                intervalId = window.setInterval(syncPermissionState, 5000);
            });

        if (!permissionStatus) {
            intervalId = window.setInterval(syncPermissionState, 5000);
        }

        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                syncPermissionState();
            }
        };

        window.addEventListener('focus', syncPermissionState);
        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            isMounted = false;

            if (resolvedPermissionStatus) {
                resolvedPermissionStatus.removeEventListener('change', syncPermissionState);
            }

            if (intervalId) {
                window.clearInterval(intervalId);
            }

            window.removeEventListener('focus', syncPermissionState);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, [hasPushManager, registration, removeStoredSubscription]);

    useEffect(() => {
        if (typeof window === 'undefined' || !registration || permission !== 'granted') {
            return undefined;
        }

        const handlePushNotificationEvent = async (event) => {
            const notification = event?.detail;
            if (!notification?.title) {
                return;
            }

            try {
                await registration.showNotification(
                    notification.title,
                    buildNotificationOptions(notification),
                );
            } catch (error) {
                const nextErrorMessage = error instanceof Error ? error.message : 'Unable to show a browser notification.';
                setErrorMessage(nextErrorMessage);
                onAddMessage?.({
                    type: 'danger',
                    title: 'Notification failed',
                    content: nextErrorMessage,
                });
            }
        };

        window.addEventListener(PUSH_NOTIFICATION_EVENT_NAME, handlePushNotificationEvent);

        return () => {
            window.removeEventListener(PUSH_NOTIFICATION_EVENT_NAME, handlePushNotificationEvent);
        };
    }, [onAddMessage, permission, registration]);

    const requestPermission = useCallback(async () => {
        if (typeof window === 'undefined' || !registration || isRequestingPermission) {
            return;
        }

        setIsRequestingPermission(true);
        setErrorMessage('');

        try {
            const nextPermission = await Notification.requestPermission();
            setPermission(nextPermission);

            if (nextPermission !== 'granted') {
                setHasSubscription(false);
                onAddMessage?.({
                    type: nextPermission === 'denied' ? 'warning' : 'info',
                    title: 'Notifications not enabled',
                    content: nextPermission === 'denied'
                        ? 'Browser notifications are blocked for this site.'
                        : 'Notification permission was not granted.',
                });
                return;
            }

            if (!hasPushManager || !publicKey) {
                resetDismissedState();
                onAddMessage?.({
                    type: 'info',
                    title: 'Notifications permission granted',
                    content: publicKey
                        ? 'Permission is enabled. Add backend subscription handling to deliver remote push events.'
                        : 'Permission is enabled. Set VITE_WEB_PUSH_PUBLIC_KEY to create a push subscription.',
                });
                return;
            }

            const existingSubscription = await registration.pushManager.getSubscription();
            if (existingSubscription) {
                await persistSubscription(existingSubscription);
                setHasSubscription(true);
                resetDismissedState();
                onAddMessage?.({
                    type: 'success',
                    title: 'Notifications ready',
                    content: 'Push notifications are already enabled in this browser.',
                });
                return;
            }

            const subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: decodeBase64Url(publicKey),
            });

            await persistSubscription(subscription);

            setHasSubscription(true);
            resetDismissedState();
            onAddMessage?.({
                type: 'success',
                title: 'Notifications enabled',
                content: 'This device is now subscribed for push notifications. If you are signed in, it is also mapped to your account.',
            });
        } catch (error) {
            const nextErrorMessage = error instanceof Error ? error.message : 'Unable to enable push notifications.';
            setErrorMessage(nextErrorMessage);
            onAddMessage?.({
                type: 'danger',
                title: 'Notifications setup failed',
                content: nextErrorMessage,
            });
        } finally {
            setIsRequestingPermission(false);
        }
    }, [hasPushManager, isRequestingPermission, onAddMessage, persistSubscription, publicKey, registration, resetDismissedState]);

    const sendTestNotification = useCallback(async () => {
        if (!registration || permission !== 'granted' || isSendingTest) {
            return;
        }

        setIsSendingTest(true);
        setErrorMessage('');

        try {
            const existingSubscription = hasPushManager
                ? await registration.pushManager.getSubscription()
                : null;

            if (publicKey && existingSubscription) {
                await userService.sendPushSubscriptionTest(existingSubscription.endpoint);
            } else {
                await registration.showNotification(
                    'ParkWhere notifications',
                    buildNotificationOptions({
                        body: 'Push notifications are configured in this browser.',
                        tag: 'parkwhere-notification-test',
                        url: window.location.pathname || '/',
                    }),
                );
            }

            onAddMessage?.({
                type: 'success',
                title: 'Test notification sent',
                content: publicKey && existingSubscription
                    ? 'A remote test push was sent to this device.'
                    : 'Check your browser or operating system notification tray.',
            });
        } catch (error) {
            const nextErrorMessage = error instanceof Error ? error.message : 'Unable to show a test notification.';
            setErrorMessage(nextErrorMessage);
            onAddMessage?.({
                type: 'danger',
                title: 'Test notification failed',
                content: nextErrorMessage,
            });
        } finally {
            setIsSendingTest(false);
        }
    }, [hasPushManager, isSendingTest, onAddMessage, permission, publicKey, registration]);

    const scheduleDelayedTestNotification = useCallback(async () => {
        if (!registration || permission !== 'granted' || isSchedulingTest) {
            return;
        }

        setIsSchedulingTest(true);
        setErrorMessage('');

        try {
            const existingSubscription = hasPushManager
                ? await registration.pushManager.getSubscription()
                : null;

            if (!publicKey || !existingSubscription) {
                throw new Error('A saved remote push subscription is required before a delayed test can be scheduled.');
            }

            await userService.sendPushSubscriptionTest(existingSubscription.endpoint, 10);

            onAddMessage?.({
                type: 'success',
                title: 'Delayed test scheduled',
                content: 'A remote push will be sent to this browser in 10 seconds. You can switch away now.',
            });
        } catch (error) {
            const nextErrorMessage = error instanceof Error ? error.message : 'Unable to schedule a delayed test notification.';
            setErrorMessage(nextErrorMessage);
            onAddMessage?.({
                type: 'danger',
                title: 'Delayed test failed',
                content: nextErrorMessage,
            });
        } finally {
            setIsSchedulingTest(false);
        }
    }, [hasPushManager, isSchedulingTest, onAddMessage, permission, publicKey, registration]);

    const hasActionableSetup = permission !== 'granted' || (hasPushManager && publicKey && !hasSubscription);
    const variant = errorMessage
        ? 'danger'
        : permission === 'granted'
            ? 'success'
            : permission === 'denied'
                ? 'warning'
                : 'info';

    let title = 'Enable browser notifications';
    let content = 'Allow ParkWhere to deliver browser alerts for parking-related updates.';

    if (!isSecureContextReady) {
        title = 'Notifications require a secure context';
        content = 'Use HTTPS or localhost to enable browser push notifications.';
    } else if (errorMessage) {
        title = 'Notifications setup failed';
        content = errorMessage;
    } else if (isInitializing) {
        title = 'Preparing notifications';
        content = 'Registering the notifications service worker.';
    } else if (permission === 'denied') {
        title = 'Notifications are blocked';
        content = 'Enable notifications for this site in your browser settings to receive alerts again.';
    } else if (permission === 'granted' && hasPushManager && !publicKey) {
        title = 'Notifications permission granted';
        content = 'Set VITE_WEB_PUSH_PUBLIC_KEY to create a browser push subscription for remote delivery.';
    } else if (permission === 'granted' && hasPushManager && hasSubscription) {
        title = 'Push notifications are active';
        content = 'This browser already has an active push subscription for ParkWhere.';
    } else if (permission === 'granted') {
        title = 'Notifications permission granted';
        content = 'This browser can show notifications, but push subscriptions are not supported here.';
    }

    const actions = useMemo(() => {
        const nextActions = [];

        if (isSecureContextReady && hasActionableSetup) {
            nextActions.push({
                id: 'enable-notifications',
                label: isRequestingPermission ? 'Enabling...' : 'Enable notifications',
                className: 'btn btn-sm btn-primary',
                disabled: isInitializing || isRequestingPermission,
                onClick: requestPermission,
            });
        }

        if (permission === 'granted' && registration) {
            nextActions.push({
                id: 'send-test-notification',
                label: isSendingTest ? 'Sending...' : 'Send test',
                className: 'btn btn-sm btn-outline-dark',
                disabled: isSendingTest,
                onClick: sendTestNotification,
            });

            if (publicKey && hasPushManager && hasSubscription) {
                nextActions.push({
                    id: 'send-delayed-test-notification',
                    label: isSchedulingTest ? 'Scheduling...' : 'Send test in 10s',
                    className: 'btn btn-sm btn-outline-primary',
                    disabled: isSchedulingTest,
                    onClick: scheduleDelayedTestNotification,
                });
            }

            if (hasPushManager && hasSubscription) {
                nextActions.push({
                    id: 'disable-notifications',
                    label: isUnsubscribing ? 'Disabling...' : 'Disable push',
                    className: 'btn btn-sm btn-outline-secondary',
                    disabled: isUnsubscribing,
                    onClick: async () => {
                        if (isUnsubscribing) {
                            return;
                        }

                        setIsUnsubscribing(true);
                        setErrorMessage('');

                        try {
                            await unsubscribeFromPush();
                        } catch (error) {
                            const nextErrorMessage = error instanceof Error ? error.message : 'Unable to disable push notifications.';
                            setErrorMessage(nextErrorMessage);
                            onAddMessage?.({
                                type: 'danger',
                                title: 'Unable to disable push notifications',
                                content: nextErrorMessage,
                            });
                        } finally {
                            setIsUnsubscribing(false);
                        }
                    },
                });
            }
        }

        return nextActions;
    }, [
        hasActionableSetup,
        hasPushManager,
        hasSubscription,
        isInitializing,
        isRequestingPermission,
        isSchedulingTest,
        isSecureContextReady,
        isSendingTest,
        isUnsubscribing,
        onAddMessage,
        permission,
        publicKey,
        registration,
        requestPermission,
        scheduleDelayedTestNotification,
        sendTestNotification,
        unsubscribeFromPush,
    ]);
    const shouldShowGlobalPrompt = !renderInline
        && isSupported
        && !isDismissed
        && !(permission === 'granted' && hasPushManager && hasSubscription && !errorMessage);

    useEffect(() => {
        if (renderInline) {
            dismissPromptMessage();
            return;
        }

        if (!shouldShowGlobalPrompt) {
            dismissPromptMessage();
            return;
        }

        onAddMessage?.({
            id: PUSH_NOTIFICATION_MESSAGE_ID,
            type: variant,
            title,
            content,
            actions,
            canBeDismissed: true,
            autoDismiss: false,
        });
    }, [
        actions,
        content,
        dismissPromptMessage,
        errorMessage,
        hasPushManager,
        hasSubscription,
        isDismissed,
        isInitializing,
        isRequestingPermission,
        isSecureContextReady,
        isSendingTest,
        isSchedulingTest,
        isSupported,
        isUnsubscribing,
        shouldShowGlobalPrompt,
        onAddMessage,
        renderInline,
        permission,
        publicKey,
        registration,
        title,
        variant,
    ]);

    useEffect(() => () => {
        dismissPromptMessage();
    }, [dismissPromptMessage]);

    useEffect(() => {
        if (!isSupported) {
            dismissPromptMessage();
        }
    }, [dismissPromptMessage, isSupported]);

    useEffect(() => {
        if (!onDismissMessage) {
            return;
        }

        if (!isDismissed) {
            return;
        }

        dismissPromptMessage();
    }, [dismissPromptMessage, isDismissed, onDismissMessage]);

    useEffect(() => {
        if (isDismissed) {
            dismissPromptMessage();
        }
    }, [dismissPromptMessage, isDismissed]);

    useEffect(() => {
        const handleBeforeUnload = () => {
            dismissPromptMessage();
        };

        window.addEventListener('beforeunload', handleBeforeUnload);

        return () => {
            window.removeEventListener('beforeunload', handleBeforeUnload);
        };
    }, [dismissPromptMessage]);

    useEffect(() => {
        const isPromptVisible = isSupported && !isDismissed;

        if (!isPromptVisible) {
            dismissPromptMessage();
        }
    }, [dismissPromptMessage, isDismissed, isSupported]);

    if (!renderInline) {
        return null;
    }

    const alertClass = variant === 'danger'
        ? 'alert-danger'
        : variant === 'warning'
            ? 'alert-warning'
            : variant === 'success'
                ? 'alert-success'
                : 'alert-info';

    return (
        <div className="card border-0 shadow-sm mb-4">
            <div className="card-header bg-white">
                <h5 className="mb-0">
                    <i className="bi bi-bell me-2"></i>Push Notifications
                </h5>
            </div>
            <div className="card-body">
                <div className={`alert ${alertClass} mb-3`} role="alert">
                    <div className="fw-semibold mb-1">{title}</div>
                    <div className="small mb-0">{content}</div>
                </div>

                <div className="d-flex flex-wrap gap-2">
                    {actions.map((action) => (
                        <button
                            key={action.id}
                            type="button"
                            className={action.className}
                            disabled={action.disabled}
                            onClick={action.onClick}
                        >
                            {action.label}
                        </button>
                    ))}
                </div>

                <div className="text-muted small mt-3 mb-0">
                    Manage push permission and this device subscription from here. When signed in, this device is also linked to your account for user-targeted notifications.
                </div>
            </div>
        </div>
    );
}

export default PushNotifications;