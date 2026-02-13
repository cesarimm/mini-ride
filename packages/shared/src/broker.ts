import amqp, { Channel, ConsumeMessage } from "amqplib";
import { env } from "./config";
import { createLogger } from "./logger";
import { EXCHANGE_NAME } from "./types";

const log = createLogger("broker");

export type MessageHandler = (
  routingKey: string,
  payload: unknown,
) => Promise<void>;

// ── In-memory fallback broker ────────────────────────────────────────────────

type InMemorySubscriber = {
  pattern: string;
  handler: MessageHandler;
};

const inMemorySubs: InMemorySubscriber[] = [];

function matchRoutingKey(pattern: string, key: string): boolean {
  const patternParts = pattern.split(".");
  const keyParts = key.split(".");
  let pi = 0;
  let ki = 0;
  while (pi < patternParts.length && ki < keyParts.length) {
    if (patternParts[pi] === "#") return true;
    if (patternParts[pi] === "*" || patternParts[pi] === keyParts[ki]) {
      pi++;
      ki++;
    } else {
      return false;
    }
  }
  return pi === patternParts.length && ki === keyParts.length;
}

class InMemoryBroker implements Broker {
  async publish(routingKey: string, payload: unknown): Promise<void> {
    log.info(`[in-memory] publish ${routingKey}`, JSON.stringify(payload));
    // Deliver asynchronously so publish returns before handlers fire
    setImmediate(() => {
      for (const sub of inMemorySubs) {
        if (matchRoutingKey(sub.pattern, routingKey)) {
          sub.handler(routingKey, payload).catch((err) =>
            log.error(`[in-memory] handler error for ${routingKey}:`, err),
          );
        }
      }
    });
  }

  async subscribe(
    _queueName: string,
    bindingKeys: string[],
    handler: MessageHandler,
  ): Promise<void> {
    for (const pattern of bindingKeys) {
      inMemorySubs.push({ pattern, handler });
      log.info(`[in-memory] subscribed to ${pattern}`);
    }
  }

  async close(): Promise<void> {
    inMemorySubs.length = 0;
  }
}

// ── RabbitMQ broker ──────────────────────────────────────────────────────────

class AmqpBroker implements Broker {
  private connection!: Awaited<ReturnType<typeof amqp.connect>>;
  private channel!: Channel;

  async connect(): Promise<void> {
    this.connection = await amqp.connect(env.AMQP_URL);
    this.channel = await this.connection.createChannel();
    await this.channel.assertExchange(EXCHANGE_NAME, "topic", {
      durable: true,
    });
    log.info("Connected to RabbitMQ");
  }

  async publish(routingKey: string, payload: unknown): Promise<void> {
    const msg = Buffer.from(JSON.stringify(payload));
    this.channel.publish(EXCHANGE_NAME, routingKey, msg, {
      persistent: true,
    });
    log.info(`Published ${routingKey}`);
  }

  async subscribe(
    queueName: string,
    bindingKeys: string[],
    handler: MessageHandler,
  ): Promise<void> {
    await this.channel.assertQueue(queueName, { durable: true });
    for (const key of bindingKeys) {
      await this.channel.bindQueue(queueName, EXCHANGE_NAME, key);
    }
    await this.channel.consume(queueName, async (msg: ConsumeMessage | null) => {
      if (!msg) return;
      try {
        const payload = JSON.parse(msg.content.toString());
        await handler(msg.fields.routingKey, payload);
        this.channel.ack(msg);
      } catch (err) {
        log.error(`Error processing ${msg.fields.routingKey}:`, err);
        this.channel.nack(msg, false, false);
      }
    });
    log.info(`Subscribed queue=${queueName} keys=[${bindingKeys.join(", ")}]`);
  }

  async close(): Promise<void> {
    await this.channel?.close();
    await this.connection?.close();
  }
}

// ── Public interface ─────────────────────────────────────────────────────────

export interface Broker {
  publish(routingKey: string, payload: unknown): Promise<void>;
  subscribe(
    queueName: string,
    bindingKeys: string[],
    handler: MessageHandler,
  ): Promise<void>;
  close(): Promise<void>;
}

export async function createBroker(): Promise<Broker> {
  if (env.DEV_INMEMORY_BROKER) {
    log.warn("Using IN-MEMORY broker (dev mode). No RabbitMQ required.");
    return new InMemoryBroker();
  }

  const broker = new AmqpBroker();
  try {
    await broker.connect();
  } catch (err) {
    log.error(
      "Failed to connect to RabbitMQ. Options:\n" +
        "  1) Install: brew install rabbitmq && brew services start rabbitmq\n" +
        "  2) Or set DEV_INMEMORY_BROKER=true in .env for demo mode\n",
      err,
    );
    throw err;
  }
  return broker;
}
