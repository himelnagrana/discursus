import mongoose from "mongoose";

export async function connectDb(uri: string): Promise<void> {
  mongoose.set("strictQuery", true);
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  } catch (err) {
    // Hide credentials in the URI from logs
    const safe = uri.replace(/\/\/([^@/]+)@/, "//***@");
    throw new Error(`Could not connect to MongoDB at ${safe}. Is it running? (${(err as Error).name})`);
  }
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
}
