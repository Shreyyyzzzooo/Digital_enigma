const router  = require('express').Router();
const engine  = require('../services/cEngine');
const gemini  = require('../services/gemini');
const { Pool }= require('pg');
const auth    = require('../middleware/auth');

const pool = new Pool({
  host: process.env.DB_HOST, database: process.env.DB_NAME,
  user: process.env.DB_USER, password: process.env.DB_PASSWORD,
});

// GET /api/challenges — list all (or by zone)
router.get('/', auth, async (req, res) => {
  const { zone } = req.query;
  const q = zone
    ? 'SELECT id,zone,title,description,difficulty,base_points,token_cost FROM challenges WHERE zone=$1 ORDER BY difficulty'
    : 'SELECT id,zone,title,description,difficulty,base_points,token_cost FROM challenges ORDER BY zone,difficulty';
  const result = await pool.query(q, zone ? [zone] : []);
  res.json(result.rows);
});

// POST /api/challenges/:id/submit
router.post('/:id/submit', auth, async (req, res) => {
  const { flag } = req.body;
  const playerId    = req.user.id;
  const challengeId = req.params.id;
  try {
    const result = await engine.submitFlag(playerId, challengeId, flag);
    // After correct solve, update difficulty recommendation
    if (result.success) {
      const adjustment = await gemini.adjustDifficulty(playerId);
      result.aiRecommendation = adjustment;
      // Emit leaderboard update via socket
      req.app.get('io').emit('leaderboard_update');
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/challenges/:id/hint — spend tokens to get AI hint
router.post('/:id/hint', auth, async (req, res) => {
  const playerId    = req.user.id;
  const challengeId = req.params.id;

  // Get challenge info for AI context
  const cRes = await pool.query(
    'SELECT * FROM challenges WHERE id=$1', [challengeId]
  );
  if (!cRes.rows.length) return res.status(404).json({ error: 'Not found' });
  const challenge = cRes.rows[0];

  // Deduct tokens
  const spent = await engine.spendTokens(playerId, challenge.token_cost);
  if (!spent.success) return res.status(400).json({ error: 'Not enough tokens' });

  try {
    const hintData = await gemini.getHint(playerId, challengeId, challenge);
    res.json(hintData);
  } catch (err) {
    // Refund on AI failure
    await engine.spendTokens(playerId, -challenge.token_cost);
    res.status(500).json({ error: 'AI hint failed' });
  }
});

module.exports = router;