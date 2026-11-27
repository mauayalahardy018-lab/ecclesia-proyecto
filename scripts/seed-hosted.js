if (process.env.NODE_ENV === "production" && process.env.ECCLESIA_DEMO_COORDINATOR_HASH) {
  await import("./seed.js");
}
