class RabbitMQConfigurer {
  constructor(rabbitMqConnection) {
    this.connection = rabbitMqConnection;
    this.config = this.connection.getConnectionConfiguration();
  }

  async configure() {
    await this.connection.exchange(this.config.topicExchange, "topic");
    await this.connection.exchange(this.config.directExchange, "direct");

    await this.connection.queue(this.config.topicExchange, this.config.primaryQueue, "#", {
      durable: true,
    });

    await this.connection.queue(
      this.config.directExchange,
      this.config.retryQueue,
      this.config.retryBindingKey,
      {
        durable: true,
        deadLetterExchange: this.config.topicExchange,
        messageTtl: this.config.retryQueueMessageTtl,
      },
    );

    await this.connection.queue(
      this.config.directExchange,
      this.config.errorQueue,
      this.config.errorBindingKey,
      { durable: true },
    );
  }
}

module.exports = { RabbitMQConfigurer };
