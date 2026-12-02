require("dotenv").config();
const crypto = require("crypto");
const { Command } = require("commander");
const ora = require("ora-classic");
const { RabbitMQConfig } = require("../rabbitmq/rabbitmq-config");
const { RabbitMQConnection } = require("../rabbitmq/rabbitmq-connection");
const { RabbitMQConfigurer } = require("../rabbitmq/rabbitmq-configurer");
const OutboxMessageRelay = require("../outbox-message-relay");
const Producer = require("../workers/producer");
const { logger, handleError } = require("../../libs/event-error");
const { SUBSCRIPTION_EXPIRY_RUN } = require("../../libs/outbox-events");
const { checkConnection } = require("../../config/db/db-connection");
const { outboxMessageRepository } = require("../../repository");

const program = new Command();

program
  .name("expire-subscriptions")
  .option("--enqueue-only", "Only insert into outbox_messages without dispatching immediately")
  .description("Enqueue and dispatch a subscription expiry check event to RabbitMQ")
  .action(async ({ enqueueOnly }) => {
    try {
      await checkConnection();

      const outbox = await outboxMessageRepository.create({
        message_id: crypto.randomUUID(),
        type: SUBSCRIPTION_EXPIRY_RUN.TYPE,
        exchange_type: SUBSCRIPTION_EXPIRY_RUN.EXCHANGE_TYPE,
        routing_key: SUBSCRIPTION_EXPIRY_RUN.ROUTING_KEY,
        body: { triggeredAt: new Date().toISOString() },
      });

      logger.success(`Enqueued ${SUBSCRIPTION_EXPIRY_RUN.TYPE} (${outbox.message_id}).`);

      if (!enqueueOnly) {
        const rabbitMQConnection = new RabbitMQConnection({
          rabbitMQConfig: new RabbitMQConfig(ora),
          reconnectPolicy: true,
        });
        await rabbitMQConnection.connect();

        const rabbitMQConfigurer = new RabbitMQConfigurer(rabbitMQConnection);
        await rabbitMQConfigurer.configure();

        const relay = new OutboxMessageRelay({
          producer: new Producer({ rabbitMQConnection }),
          outboxMessageRepository,
        });
        await relay.execute(10);
      }

      process.exit(0);
    } catch (error) {
      handleError(error);
    }
  });

program.parse(process.argv);
