import { useEffect, useState } from 'react';

const DISMISS_STORAGE_KEY = 'parkwhere-push-notifications-dismissed';
const SERVICE_WORKER_URL = '/push-notifications-sw.js';
export const PUSH_NOTIFICATION_EVENT_NAME = 'parkwhere:push-notification';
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

function PushNotifications({ onAddMessage, onDismissMessage }) {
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
    const [isDismissed, setIsDismissed] = useState(readDismissedState);
    const [errorMessage, setErrorMessage] = useState('');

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
                const serviceWorkerRegistration = await navigator.serviceWorker.register(SERVICE_WORKER_URL);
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
    }, []);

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
    }, [hasPushManager, registration]);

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

    const resetDismissedState = () => {
        writeDismissedState(false);
        setIsDismissed(false);
    };

    const dismissBanner = () => {
        writeDismissedState(true);
        setIsDismissed(true);
    };

    const requestPermission = async () => {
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
                setHasSubscription(true);
                resetDismissedState();
                onAddMessage?.({
                    type: 'success',
                    title: 'Notifications ready',
                    content: 'Push notifications are already enabled in this browser.',
                });
                return;
            }

            await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: decodeBase64Url(publicKey),
            });

            setHasSubscription(true);
            resetDismissedState();
            onAddMessage?.({
                type: 'success',
                title: 'Notifications enabled',
                content: 'This browser is now subscribed for push notifications.',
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
    };

    const dismissPromptMessage = () => {
        onDismissMessage?.(PUSH_NOTIFICATION_MESSAGE_ID);
    };

    const sendTestNotification = async () => {
        if (!registration || permission !== 'granted' || isSendingTest) {
            return;
        }

        setIsSendingTest(true);
        setErrorMessage('');

        try {
            await registration.showNotification(
                'ParkWhere notifications',
                buildNotificationOptions({
                    body: 'Push notifications are configured in this browser.',
                    tag: 'parkwhere-notification-test',
                    url: window.location.pathname || '/',
                }),
            );

            onAddMessage?.({
                type: 'success',
                title: 'Test notification sent',
                content: 'Check your browser or operating system notification tray.',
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
    };

    useEffect(() => {
        if (!isSupported || isDismissed) {
            dismissPromptMessage();
            return;
        }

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

        const actions = [];

        if (isSecureContextReady && hasActionableSetup) {
            actions.push({
                id: 'enable-notifications',
                label: isRequestingPermission ? 'Enabling...' : 'Enable notifications',
                className: 'btn btn-sm btn-primary',
                disabled: isInitializing || isRequestingPermission,
                onClick: requestPermission,
            });
        }

        if (permission === 'granted' && registration) {
            actions.push({
                id: 'send-test-notification',
                label: isSendingTest ? 'Sending...' : 'Send test',
                className: 'btn btn-sm btn-outline-dark',
                disabled: isSendingTest,
                onClick: sendTestNotification,
            });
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
        errorMessage,
        hasPushManager,
        hasSubscription,
        isDismissed,
        isInitializing,
        isRequestingPermission,
        isSecureContextReady,
        isSendingTest,
        isSupported,
        onAddMessage,
        permission,
        publicKey,
        registration,
    ]);

    useEffect(() => () => {
        dismissPromptMessage();
    }, []);

    useEffect(() => {
        if (!isSupported) {
            dismissPromptMessage();
        }
    }, [isSupported]);

    useEffect(() => {
        if (!onDismissMessage) {
            return;
        }

        if (!isDismissed) {
            return;
        }

        dismissPromptMessage();
    }, [isDismissed, onDismissMessage]);

    useEffect(() => {
        if (isDismissed) {
            dismissPromptMessage();
        }
    }, [isDismissed]);

    useEffect(() => {
        const handleBeforeUnload = () => {
            dismissPromptMessage();
        };

        window.addEventListener('beforeunload', handleBeforeUnload);

        return () => {
            window.removeEventListener('beforeunload', handleBeforeUnload);
        };
    }, []);

    useEffect(() => {
        const isPromptVisible = isSupported && !isDismissed;

        if (!isPromptVisible) {
            dismissPromptMessage();
        }
    }, [isDismissed, isSupported]);

    return null;
}

export default PushNotifications;