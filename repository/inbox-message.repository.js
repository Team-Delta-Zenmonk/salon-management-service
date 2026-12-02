const BaseRepository = require("./base.repository");
const { InboxMessage } = require("../models");

class InboxMessageRepository extends BaseRepository {
  constructor() {
    super({ model: InboxMessage });
  }

  async getInboxMessage(message_id, handler_name) {
    return this.findOne({ message_id, handler_name });
  }

  async storeInboxMessage({ message_id, handler_name }, transaction = null) {
    return this.create({ message_id, handler_name }, transaction ? { transaction } : {});
  }
}

module.exports = new InboxMessageRepository();
