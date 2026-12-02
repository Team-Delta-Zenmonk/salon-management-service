class Producer {
  constructor({ logger = console, rabbitMQConnection }) {
    this.connection = rabbitMQConnection;
    this.config = this.connection.getConnectionConfiguration();
    this.logger = logger;
  }

  async publishMessages(messages) {
    for (const message of messages) {
      await this._publishOne(message);
    }
    await this.connection.closeConnection();
  }

  async _publishOne(outboxMessage) {
    try {
      const body = outboxMessage.getBody();
      const properties = outboxMessage.getProperties();
      const routingKey = outboxMessage.routing_key || outboxMessage.type;

      const isPublished = await this.connection.publish(
        this.config.topicExchange,
        routingKey,
        JSON.stringify(body),
        { ...properties, persistent: true },
      );

      if (!isPublished) {
        throw new Error("Message could not be published to RabbitMQ.");
      }

      outboxMessage.markAsSent();
      await outboxMessage.save();
    } catch (error) {
      this.logger.error(
        `[Producer] Failed to publish ${outboxMessage.type} (${outboxMessage.message_id}):`,
        error.message || error,
      );
    }
  }
}

module.exports = Producer;
