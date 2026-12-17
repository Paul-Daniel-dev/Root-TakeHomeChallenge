import path from "node:path";
import express, { type ErrorRequestHandler } from "express";
import { gridRouter } from "./routes/grid.js";

const app = express();
const PORT = Number(process.env.PORT ?? 3001);

const feDist = path.resolve(import.meta.dirname, "../../FE/dist");

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", time: new Date().toISOString() });
});

app.use("/api/grid", gridRouter);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use(express.static(feDist));

// Anything that throws ends up here, as JSON the UI can show
const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({
    error: "Internal error",
    message: "Something went wrong building the grid. Treat every zone as unknown.",
  });
};
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`BE listening on http://localhost:${PORT}`);
});