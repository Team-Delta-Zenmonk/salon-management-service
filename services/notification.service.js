const { notificationRepository } = require("../repository");
const { error } = require("../libs");
const socketManager = require("../libs/socket.manager");
const { logger } = require("../libs/event-error");

exports.sendNotification = async ({
  salonId,
  bookingId,
  type,
  title,
  message,
  data,
  transaction = null,
}) => {
  if (!type || !title || !message) {
    throw new Error("sendNotification: type, title, and message are required");
  }

  try {
    const notification = await notificationRepository.create(
      {
        booking_id: bookingId ?? null,
        type,
        title,
        message,
        data: data ?? {},
      },
      transaction ? { transaction } : {},
    );

    const emit = () => {
      if (salonId) {
        socketManager.sendToSalon(salonId, {
          event: "NOTIFICATION_RECEIVED",
          data: notification,
        });
      }
    };

    if (transaction?.afterCommit) {
      transaction.afterCommit(emit);
    } else {
      emit();
    }

    return notification;
  } catch (err) {
    logger.error(`[NotificationService] Failed for Salon #${salonId}:`, err);
    throw err;
  }
};

exports.listNotifications = async (payload) => {
  const { salon, query } = payload;
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
  const offset = (page - 1) * limit;

  if (salon?.schema_status && salon.schema_status !== "success") {
    return {
      data: [],
      total: 0,
      current_page: page,
      per_page: limit,
      unread_notification_count: 0,
    };
  }

  const where = {};
  if (query.is_read !== undefined) {
    where.is_read = query.is_read === "true" || query.is_read === true;
  }

  const [result, unread_notification_count] = await Promise.all([
    notificationRepository.findAndCountAll({
      criteria: where,
      order: [["created_at", "DESC"]],
      limit,
      offset,
    }),
    notificationRepository.count({
      where: { is_read: false },
    }),
  ]);

  return {
    data: result.rows,
    total: result.count,
    current_page: page,
    per_page: limit,
    unread_notification_count,
  };
};

exports.markAsRead = async (payload) => {
  const { salon, params } = payload;
  const { uuid } = params;

  const updated = await notificationRepository.markAsRead(uuid);
  if (!updated) {
    throw new error.BadRequest("Notification not found");
  }

  return { message: "Notification marked as read" };
};

exports.markAllAsRead = async (payload) => {
  const { salon } = payload;
  const updatedCount = await notificationRepository.markAllAsRead();
  return { message: "All notifications marked as read", updated_count: updatedCount };
};

exports.deleteNotification = async (payload) => {
  const { salon, params } = payload;
  const { uuid } = params;

  const deletedCount = await notificationRepository.softDelete({
    uuid,
  });

  if (!deletedCount) {
    throw new error.BadRequest("Notification not found");
  }

  return { message: "Notification deleted successfully" };
};
