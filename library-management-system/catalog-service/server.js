const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// --- Config comes ONLY from environment variables, never hardcoded ---
const PORT = process.env.PORT || 4000;
const DB_HOST = process.env.DB_HOST || 'localhost';
const DB_PORT = process.env.DB_PORT || 3306;
const DB_NAME = process.env.DB_NAME || 'catalogdb';
const DB_USER = process.env.DB_USER || 'root';
const DB_PASS = process.env.DB_PASS || '';

let pool;

async function initDb() {
  for (let attempt = 1; attempt <= 10; attempt++) {
    try {
      pool = mysql.createPool({
        host: DB_HOST, port: DB_PORT, user: DB_USER,
        password: DB_PASS, database: DB_NAME,
        waitForConnections: true, connectionLimit: 10
      });

      await pool.query(`
        CREATE TABLE IF NOT EXISTS books (
          id INT AUTO_INCREMENT PRIMARY KEY,
          title VARCHAR(255) NOT NULL,
          author VARCHAR(255) NOT NULL,
          isbn VARCHAR(50),
          total_copies INT DEFAULT 1,
          available_copies INT DEFAULT 1,
          createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      console.log('Catalog Service: connected to MySQL at', DB_HOST);
      return;
    } catch (err) {
      console.log(`DB not ready yet (attempt ${attempt}/10): ${err.message}`);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  console.error('Could not connect to MySQL after retries.');
}

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'catalog-service' }));

// Browse catalog
app.get('/books', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM books ORDER BY createdAt DESC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Staff adds a book
app.post('/books', async (req, res) => {
  try {
    const { title, author, isbn, total_copies } = req.body;
    if (!title || !author) {
      return res.status(400).json({ error: 'title and author are required' });
    }
    const copies = total_copies || 1;
    const [result] = await pool.query(
      'INSERT INTO books (title, author, isbn, total_copies, available_copies) VALUES (?, ?, ?, ?, ?)',
      [title, author, isbn || null, copies, copies]
    );
    res.status(201).json({ id: result.insertId, title, author, isbn, total_copies: copies, available_copies: copies });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Called by Membership Service when a book is borrowed/returned, to adjust availability
app.patch('/books/:id/availability', async (req, res) => {
  try {
    const { delta } = req.body; // -1 when borrowed, +1 when returned
    await pool.query(
      'UPDATE books SET available_copies = available_copies + ? WHERE id = ?',
      [delta, req.params.id]
    );
    const [rows] = await pool.query('SELECT * FROM books WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/books/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM books WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

initDb().then(() => {
  app.listen(PORT, () => console.log(`Catalog Service running on port ${PORT}`));
});
