const { Notification } = require("../models");
const BaseRepository = require("./base.repository");

class NotificationRepository extends BaseRepository {
  constructor(payload) {
    super(payload);
  }

  async markAsRead(uuid) {
    const [updatedRows] = await this.getModel().update(
      {
        is_read: true,
        read_at: new Date(),
      },
      {
        where: {
          uuid,
        },
      },
    );
    return updatedRows > 0;
  }

  async markAllAsRead() {
    const [updatedRows] = await this.getModel().update(
      {
        is_read: true,
        read_at: new Date(),
      },
      {
        where: {
          is_read: false,
        },
      },
    );
    return updatedRows;
  }
}

module.exports = new NotificationRepository({ model: Notification });
