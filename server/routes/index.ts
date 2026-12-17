import type { Route } from '../lib/types.js'
import { healthHandler } from './health.js'
import {
  loginHandler,
  logoutHandler,
  registerHandler,
  refreshHandler,
  getCurrentMemberHandler,
  requestPasswordResetHandler,
  confirmPasswordResetHandler,
  verifyEmailHandler,
} from './auth.js'
import {
  changeMyPasswordHandler,
  deleteMyAccountHandler,
  deleteMyAvatarHandler,
  exportMyDataHandler,
  getMyEngagementHandler,
  getMapMembersHandler,
  getMemberHandler,
  getNotificationPreferencesHandler,
  listMembersHandler,
  updateMyProfileHandler,
  updateNotificationPreferencesHandler,
  uploadMyAvatarHandler,
} from './members.js'
import {
  createCommentHandler,
  createPostHandler,
  deletePostHandler,
  likePostHandler,
  listPostsHandler,
  reportPostHandler,
  updatePostHandler,
} from './posts.js'
import {
  cancelEventHandler,
  createEventHandler,
  createRsvpHandler,
  deleteRsvpHandler,
  checkInHandler,
  getEventHandler,
  listEventAttendeesHandler,
  listEventsHandler,
  updateEventHandler,
} from './events.js'
import {
  getAdminSummaryHandler,
  listAdminMembersHandler,
  updateMemberRoleHandler,
  listReportsHandler,
  updateReportHandler,
  moderatePostHandler,
  getAdminMetricsHandler,
  listAuditEntriesHandler,
} from './admin.js'
import { getMediaHandler, uploadMediaHandler } from './media.js'
import {
  createMemberInteractionHandler,
  listMemberInteractionsHandler,
} from './interactions.js'
import {
  createChatMessageHandler,
  createChatThreadHandler,
  listChatMessagesHandler,
  listChatThreadsHandler,
} from './chat.js'
import { subscribePushHandler, unsubscribePushHandler } from './push.js'
import { reverseGeocodeHandler, searchGeocodeHandler } from './geocode.js'
import {
  listNotificationsHandler,
  markAllNotificationsReadHandler,
  markNotificationReadHandler,
} from './notifications.js'
import { getPublicEventHandler, createPublicRsvpHandler } from './public.js'

/**
 * Tabela de rotas da API.
 *
 * Cada linha corresponde a uma operação de `openapi/openapi.json` (mesmo `operationId`).
 * O teste `server/routes/contract.test.ts` garante a correspondência 1:1 entre esta tabela e
 * o contrato — nenhuma rota extra, nenhuma operação sem rota.
 *
 * As operações marcadas como `pending` devolvem `501` até a sprint que as implementa.
 */
export const routes: Route[] = [
  // ── Operação (fora do contrato) ────────────────────────────────────────────────
  { method: 'GET', path: '/health', operationId: 'health', handler: healthHandler },

  // ── auth — sprint B3 ──────────────────────────────────────────────────────────
  { method: 'POST', path: '/auth/login', operationId: 'login', handler: loginHandler },
  { method: 'POST', path: '/auth/logout', operationId: 'logout', handler: logoutHandler },
  {
    method: 'POST',
    path: '/auth/refresh',
    operationId: 'refreshSession',
    handler: refreshHandler,
  },
  {
    method: 'GET',
    path: '/auth/me',
    operationId: 'getCurrentMember',
    handler: getCurrentMemberHandler,
  },
  { method: 'POST', path: '/auth/register', operationId: 'register', handler: registerHandler },
  {
    method: 'POST',
    path: '/auth/password-reset',
    operationId: 'requestPasswordReset',
    handler: requestPasswordResetHandler,
  },
  {
    method: 'POST',
    path: '/auth/password-reset/confirm',
    operationId: 'confirmPasswordReset',
    handler: confirmPasswordResetHandler,
  },
  {
    method: 'POST',
    path: '/auth/verify-email',
    operationId: 'verifyEmail',
    handler: verifyEmailHandler,
  },

  // ── members — sprints B4, B7.2 e B7.4 ─────────────────────────────────────────
  {
    method: 'GET',
    path: '/members',
    operationId: 'listMembers',
    handler: listMembersHandler,
  },
  {
    method: 'GET',
    path: '/members/map',
    operationId: 'getMapMembers',
    handler: getMapMembersHandler,
  },
  {
    method: 'GET',
    path: '/members/:memberId',
    operationId: 'getMember',
    handler: getMemberHandler,
  },
  {
    method: 'POST',
    path: '/members/:memberId/interactions',
    operationId: 'createMemberInteraction',
    handler: createMemberInteractionHandler,
  },
  {
    method: 'GET',
    path: '/members/:memberId/interactions',
    operationId: 'listMemberInteractions',
    handler: listMemberInteractionsHandler,
  },

  // ── chat — F4 ────────────────────────────────────────────────────────────
  {
    method: 'POST',
    path: '/chat/threads',
    operationId: 'createChatThread',
    handler: createChatThreadHandler,
  },
  {
    method: 'GET',
    path: '/chat/threads',
    operationId: 'listChatThreads',
    handler: listChatThreadsHandler,
  },
  {
    method: 'GET',
    path: '/chat/threads/:threadId/messages',
    operationId: 'listChatMessages',
    handler: listChatMessagesHandler,
  },
  {
    method: 'POST',
    path: '/chat/threads/:threadId/messages',
    operationId: 'createChatMessage',
    handler: createChatMessageHandler,
  },
  {
    method: 'PUT',
    path: '/members/me',
    operationId: 'updateMyProfile',
    handler: updateMyProfileHandler,
  },
  {
    method: 'DELETE',
    path: '/members/me',
    operationId: 'deleteMyAccount',
    handler: deleteMyAccountHandler,
  },
  {
    method: 'GET',
    path: '/members/me/engagement',
    operationId: 'getMyEngagement',
    handler: getMyEngagementHandler,
  },
  {
    method: 'POST',
    path: '/members/me/avatar',
    operationId: 'uploadMyAvatar',
    handler: uploadMyAvatarHandler,
  },
  {
    method: 'DELETE',
    path: '/members/me/avatar',
    operationId: 'deleteMyAvatar',
    handler: deleteMyAvatarHandler,
  },
  {
    method: 'POST',
    path: '/members/me/password',
    operationId: 'changeMyPassword',
    handler: changeMyPasswordHandler,
  },
  {
    method: 'GET',
    path: '/members/me/export',
    operationId: 'exportMyData',
    handler: exportMyDataHandler,
  },
  {
    method: 'GET',
    path: '/members/me/notification-preferences',
    operationId: 'getNotificationPreferences',
    handler: getNotificationPreferencesHandler,
  },
  {
    method: 'PUT',
    path: '/members/me/notification-preferences',
    operationId: 'updateNotificationPreferences',
    handler: updateNotificationPreferencesHandler,
  },

  // ── posts — sprints B7.2 e B7.3 ───────────────────────────────────────────────
  { method: 'GET', path: '/posts', operationId: 'listPosts', handler: listPostsHandler },
  { method: 'POST', path: '/posts', operationId: 'createPost', handler: createPostHandler },
  {
    method: 'PUT',
    path: '/posts/:postId',
    operationId: 'updatePost',
    handler: updatePostHandler,
  },
  {
    method: 'DELETE',
    path: '/posts/:postId',
    operationId: 'deletePost',
    handler: deletePostHandler,
  },
  {
    method: 'POST',
    path: '/posts/:postId/likes',
    operationId: 'likePost',
    handler: likePostHandler,
  },
  {
    method: 'POST',
    path: '/posts/:postId/comments',
    operationId: 'createComment',
    handler: createCommentHandler,
  },
  {
    method: 'POST',
    path: '/posts/:postId/reports',
    operationId: 'reportPost',
    handler: reportPostHandler,
  },

  // ── events — sprints B4, B7.2 e B7.3 ─────────────────────────────────────────
  { method: 'GET', path: '/events', operationId: 'listEvents', handler: listEventsHandler },
  { method: 'POST', path: '/events', operationId: 'createEvent', handler: createEventHandler },
  {
    method: 'GET',
    path: '/events/:eventId',
    operationId: 'getEvent',
    handler: getEventHandler,
  },
  {
    method: 'PUT',
    path: '/events/:eventId',
    operationId: 'updateEvent',
    handler: updateEventHandler,
  },
  {
    method: 'GET',
    path: '/events/:eventId/attendees',
    operationId: 'listEventAttendees',
    handler: listEventAttendeesHandler,
  },
  {
    method: 'POST',
    path: '/events/:eventId/cancellation',
    operationId: 'cancelEvent',
    handler: cancelEventHandler,
  },
  {
    method: 'POST',
    path: '/events/:eventId/check-ins',
    operationId: 'checkInEvent',
    handler: checkInHandler,
  },
  {
    method: 'POST',
    path: '/events/:eventId/rsvps',
    operationId: 'createRsvp',
    handler: createRsvpHandler,
  },
  {
    method: 'DELETE',
    path: '/events/:eventId/rsvps',
    operationId: 'deleteRsvp',
    handler: deleteRsvpHandler,
  },

  // ── public — sprint B7.5 ───────────────────────────────────────────────────────
  {
    method: 'GET',
    path: '/public/events/:publicToken',
    operationId: 'getPublicEvent',
    handler: getPublicEventHandler,
  },
  {
    method: 'POST',
    path: '/public/events/:publicToken/rsvps',
    operationId: 'createPublicRsvp',
    handler: createPublicRsvpHandler,
  },

  // ── admin — sprint B6 ─────────────────────────────────────────────────────────
  {
    method: 'GET',
    path: '/admin/summary',
    operationId: 'getAdminSummary',
    handler: getAdminSummaryHandler,
  },
  {
    method: 'GET',
    path: '/admin/members',
    operationId: 'listAdminMembers',
    handler: listAdminMembersHandler,
  },
  {
    method: 'PATCH',
    path: '/admin/members/:memberId/role',
    operationId: 'updateMemberRole',
    handler: updateMemberRoleHandler,
  },
  {
    method: 'GET',
    path: '/admin/reports',
    operationId: 'listReports',
    handler: listReportsHandler,
  },
  {
    method: 'PATCH',
    path: '/admin/reports/:reportId',
    operationId: 'updateReport',
    handler: updateReportHandler,
  },
  {
    method: 'POST',
    path: '/admin/posts/:postId/moderation',
    operationId: 'moderatePost',
    handler: moderatePostHandler,
  },
  {
    method: 'GET',
    path: '/admin/metrics',
    operationId: 'getAdminMetrics',
    handler: getAdminMetricsHandler,
  },
  {
    method: 'GET',
    path: '/admin/audit',
    operationId: 'listAuditEntries',
    handler: listAuditEntriesHandler,
  },

  // ── media — sprint C1 ─────────────────────────────────────────────────────────
  { method: 'POST', path: '/media', operationId: 'uploadMedia', handler: uploadMediaHandler },
  {
    method: 'GET',
    path: '/media/:mediaId',
    operationId: 'getMedia',
    handler: getMediaHandler,
  },

  // ── geocode — sprint C6 ───────────────────────────────────────────────────────
  {
    method: 'GET',
    path: '/geocode/search',
    operationId: 'searchGeocode',
    handler: searchGeocodeHandler,
  },
  {
    method: 'GET',
    path: '/geocode/reverse',
    operationId: 'reverseGeocode',
    handler: reverseGeocodeHandler,
  },

  // ── push — sprint C3 ──────────────────────────────────────────────────────────
  {
    method: 'POST',
    path: '/push/subscriptions',
    operationId: 'subscribePush',
    handler: subscribePushHandler,
  },
  {
    method: 'DELETE',
    path: '/push/subscriptions',
    operationId: 'unsubscribePush',
    handler: unsubscribePushHandler,
  },

  // ── notifications — Trilha F5 ─────────────────────────────────────────────────
  {
    method: 'GET',
    path: '/notifications',
    operationId: 'listNotifications',
    handler: listNotificationsHandler,
  },
  {
    method: 'POST',
    path: '/notifications/read-all',
    operationId: 'markAllNotificationsRead',
    handler: markAllNotificationsReadHandler,
  },
  {
    method: 'POST',
    path: '/notifications/:notificationId/read',
    operationId: 'markNotificationRead',
    handler: markNotificationReadHandler,
  },
]
