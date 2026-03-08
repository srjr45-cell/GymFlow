import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database("gymflow.db");

// Initialize database
db.exec(`
  CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    hour TEXT NOT NULL,
    count INTEGER DEFAULT 0,
    UNIQUE(date, hour)
  )
`);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  app.get("/api/attendance", (req, res) => {
    const { date } = req.query;
    if (!date) return res.status(400).json({ error: "Date is required" });
    
    const stmt = db.prepare("SELECT hour, count FROM attendance WHERE date = ?");
    const rows = stmt.all(date);
    res.json(rows);
  });

  app.post("/api/attendance", (req, res) => {
    const { date, hour, count } = req.body;
    if (!date || !hour || count === undefined) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const stmt = db.prepare(`
      INSERT INTO attendance (date, hour, count)
      VALUES (?, ?, ?)
      ON CONFLICT(date, hour) DO UPDATE SET count = excluded.count
    `);
    stmt.run(date, hour, count);
    res.json({ success: true });
  });

  app.get("/api/stats/hourly", (req, res) => {
    const stmt = db.prepare(`
      SELECT hour, AVG(count) as avg_count
      FROM attendance
      GROUP BY hour
      ORDER BY hour
    `);
    const rows = stmt.all();
    res.json(rows);
  });

  app.get("/api/stats/monthly", (req, res) => {
    const stmt = db.prepare(`
      SELECT strftime('%m', date) as month, AVG(count) as avg_count
      FROM attendance
      GROUP BY month
      ORDER BY month
    `);
    const rows = stmt.all();
    res.json(rows);
  });

  app.get("/api/stats/weekly", (req, res) => {
    // strftime('%w', date) returns 0 for Sunday, 1 for Monday, etc.
    const stmt = db.prepare(`
      SELECT strftime('%w', date) as day_of_week, AVG(count) as avg_count
      FROM attendance
      GROUP BY day_of_week
      ORDER BY (day_of_week + 6) % 7
    `);
    const rows = stmt.all();
    res.json(rows);
  });

  app.get("/api/stats/daily-month", (req, res) => {
    const { month, year } = req.query;
    if (!month || !year) return res.status(400).json({ error: "Month and Year are required" });
    
    const monthStr = month.toString().padStart(2, '0');
    const pattern = `${year}-${monthStr}-%`;
    
    const stmt = db.prepare(`
      SELECT date, AVG(count) as avg_count
      FROM attendance
      WHERE date LIKE ?
      GROUP BY date
      ORDER BY date
    `);
    const rows = stmt.all(pattern);
    res.json(rows);
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
