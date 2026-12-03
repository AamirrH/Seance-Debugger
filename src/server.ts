import express from "express";
import path from "path";
import seanceRouter from "./routes/seance.js";

// Load .env if present (simple manual loader, no dotenv dependency)
import fs from "fs";
const envPath = path.join(process.cwd(), ".env");
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^([^#=\s][^=]*)=(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, "");
  }
}

const app = express();
const PORT = parseInt(process.env.PORT ?? "3000", 10);

// Resolve public directory (CJS __dirname is available)
const publicDir = path.join(__dirname, "..", "public");

app.use(express.json({ limit: "3mb" }));

// API routes
app.use("/api/seance", seanceRouter);

// Serve new UI by default, old UI at /old
app.get("/old", (_req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

// Serve root with new HTML
app.get("/", (_req, res) => {
  res.sendFile(path.join(publicDir, "index-new.html"));
});

// Static assets (but not index.html)
app.use(express.static(publicDir, { index: false }));

app.listen(PORT, () => {
  console.log(`👻 Terminal Ghost Debugger running at http://localhost:${PORT}`);
});

export default app;
