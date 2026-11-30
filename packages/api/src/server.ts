import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { connectDb } from "./db.js";

async function main() {
  const config = loadConfig();
  await connectDb(config.MONGO_URI);

  const app = await buildApp({ config });
  await app.listen({ port: config.API_PORT, host: config.API_HOST });

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
