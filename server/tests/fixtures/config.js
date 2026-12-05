export const env = {
  NODE_ENV: "test",
  PORT: "5000",
  MONGO_URI: "mongodb://127.0.0.1:27017/live_delivery",
  JWT_SECRET: "unit-tests-only-synthetic-secret-value",
  JWT_ISSUER: "fixture",
  JWT_AUDIENCE: "fixture-client",
  CLIENT_ORIGIN: "http://localhost:5173",
};
