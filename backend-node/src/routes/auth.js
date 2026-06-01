const router  = require('express').Router();
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const { Pool }= require('pg');

const pool = new Pool({
  host: process.env.DB_HOST, database: process.env.DB_NAME,
  user: process.env.DB_USER, password: process.env.DB_PASSWORD,
});

router.post('/register', async (req, res) => {
  const { username, password } = req.body;
  const hash = await bcrypt.hash(password, 10);
  try {
    const result = await pool.query(
      'INSERT INTO players (username, password_hash) VALUES ($1, $2) RETURNING id, username, tokens',
      [username, hash]
    );
    const token = jwt.sign({ id: result.rows[0].id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, player: result.rows[0] });
  } catch {
    res.status(400).json({ error: 'Username taken' });
  }
});

router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  const result = await pool.query('SELECT * FROM players WHERE username=$1', [username]);
  if (!result.rows.length) return res.status(401).json({ error: 'Invalid credentials' });
  const player = result.rows[0];
  const valid  = await bcrypt.compare(password, player.password_hash);
  if (!valid) return res.status(401).json({ error: 'Invalid credentials' });
  const token = jwt.sign({ id: player.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, player: { id: player.id, username: player.username, tokens: player.tokens } });
});

module.exports = router;