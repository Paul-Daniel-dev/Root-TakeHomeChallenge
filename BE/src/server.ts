import path from "node:path";
import express from "express";

const app = express();
const PORT = Number(process.env.PORT ?? 3001);

const feDist = path.resolve(import.meta.dirname, "../../FE/dist");

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", time: new Date().toISOString() });
});

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use(express.static(feDist));

app.listen(PORT, () => {
  console.log(`BE listening on http://localhost:${PORT}`);
});