import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import { healthRouter } from "./server/routes/health.ts";
import { publicRouter } from "./server/routes/public.ts";
import { authRouter } from "./server/routes/auth.ts";
import { productsAdminRouter } from "./server/routes/admin/products.ts";
import { errorHandler } from "./server/middleware/errorHandler.ts";
import { initializeDatabase } from "./server/db/index.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

app.use(cors({
  origin: process.env.APP_URL ? [process.env.APP_URL] : true,
  credentials: true
}));
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));

app.use("/", healthRouter);
app.use("/api", healthRouter);
app.use("/api/public", publicRouter);
app.use("/api/auth", authRouter);
app.use("/api/admin", productsAdminRouter);

app.get("/api", (_req, res) => {
  res.json({ name: "TREND Phone Showcase API", status: "active", version: "1.0.0" });
});

async function startServer() {
  initializeDatabase();

  if (!isProduction) {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== "true",
        watch: process.env.DISABLE_HMR === "true" ? null : {}
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => res.sendFile(path.resolve(distPath, "index.html")));
  }

  app.use(errorHandler);
  app.listen(PORT, "0.0.0.0", () => {
    console.log("TREND Phone Showcase running on port " + PORT);
    console.log("Health: http://localhost:" + PORT + "/health");
  });
}

startServer().catch((error) => {
  console.error("Failed to start TREND:", error);
  process.exit(1);
});
