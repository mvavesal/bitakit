/**
 * Notification topics are server files: a plugin puts each one in
 * `server/contributions/notification-topics/<name>.ts` (`defineNotificationTopic`). Its id is
 * `<plugin>.<file>`.
 */
export default function discovery() {
  return [
    {
      name: 'notification-topics',
      directory: 'notification-topics',
      runtime: 'server',
      from: '@bitakit/inbox',
      normalize: 'discoverNotificationTopics',
    },
  ];
}
