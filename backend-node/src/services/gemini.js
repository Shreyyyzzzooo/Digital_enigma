const { GoogleGenerativeAI } = require('@google/generative-ai');
const { Pool } = require('pg');

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const pool  = new Pool({
  host: process.env.DB_HOST, database: process.env.DB_NAME,
  user: process.env.DB_USER, password: process.env.DB_PASSWORD,
});

// ---------- Internal helpers ----------

async function getPlayerStats(playerId) {
  const res = await pool.query(`
    SELECT
      p.total_score,
      p.tokens,
      COUNT(s.id) FILTER (WHERE s.is_correct) AS solves,
      COUNT(s.id) FILTER (WHERE NOT s.is_correct) AS fails,
      COALESCE(ai.hint_level, 0)             AS hint_level,
      COALESCE(ai.difficulty_adjustment, 0)  AS diff_adj
    FROM players p
    LEFT JOIN submissions s   ON s.player_id = p.id
    LEFT JOIN ai_sessions ai  ON ai.player_id = p.id AND ai.challenge_id = $2
    WHERE p.id = $1
    GROUP BY p.total_score, p.tokens, ai.hint_level, ai.difficulty_adjustment
  `, [playerId, playerId]); // pass challengeId from caller when needed
  return res.rows[0];
}

async function upsertAISession(playerId, challengeId, hintLevel, diffAdj) {
  await pool.query(`
    INSERT INTO ai_sessions (player_id, challenge_id, hint_level, difficulty_adjustment, last_updated)
    VALUES ($1, $2, $3, $4, NOW())
    ON CONFLICT (player_id) DO UPDATE
      SET hint_level = $3, difficulty_adjustment = $4, last_updated = NOW()
  `, [playerId, challengeId, hintLevel, diffAdj]);
}

// ---------- Public API ----------

/**
 * getHint — Gemini generates a progressive contextual hint.
 * Each call costs tokens and increments hint_level (more detail each time).
 */
async function getHint(playerId, challengeId, challengeInfo) {
  // Fetch player performance
  const stats = await pool.query(
    'SELECT total_score, tokens FROM players WHERE id=$1', [playerId]
  );
  const player = stats.rows[0];

  // Fetch current hint level for this challenge
  const sessionRes = await pool.query(
    'SELECT hint_level FROM ai_sessions WHERE player_id=$1 AND challenge_id=$2',
    [playerId, challengeId]
  );
  const currentLevel = sessionRes.rows.length ? sessionRes.rows[0].hint_level : 0;
  const nextLevel = Math.min(currentLevel + 1, 3); // max 3 hints

  const hintDirectives = [
    'Give a very vague conceptual nudge — do not mention the technique by name.',
    'Give a moderate hint naming the technique but not the exact steps.',
    'Give a detailed step-by-step walkthrough without revealing the flag.',
  ];

  const model = genAI.getGenerativeModel({ model: 'gemini-pro' });
  const prompt = `
You are an expert CTF (Capture The Flag) mentor AI.

Challenge zone: ${challengeInfo.zone}
Challenge title: ${challengeInfo.title}
Challenge description: ${challengeInfo.description}
Difficulty: ${challengeInfo.difficulty}/3
Player total score: ${player.total_score}
Player tokens: ${player.tokens}
Hint level requested: ${nextLevel}/3

Hint directive: ${hintDirectives[nextLevel - 1]}

Rules:
- NEVER reveal the flag directly
- Keep the hint under 80 words
- Be encouraging and educational
- Tailor language to difficulty level
`;

  const result = await model.generateContent(prompt);
  const hint = result.response.text();

  // Update AI session
  await upsertAISession(playerId, challengeId, nextLevel, 0);

  return { hint, hintLevel: nextLevel, maxLevel: 3 };
}

/**
 * adjustDifficulty — Gemini analyzes player performance and recommends
 * easier or harder challenges next, and adjusts point multipliers.
 */
async function adjustDifficulty(playerId) {
  const res = await pool.query(`
    SELECT
      p.total_score,
      COUNT(s.id) FILTER (WHERE s.is_correct) AS solves,
      COUNT(s.id) FILTER (WHERE NOT s.is_correct) AS fails,
      AVG(CASE WHEN s.is_correct THEN 1 ELSE 0 END) AS success_rate
    FROM players p
    LEFT JOIN submissions s ON s.player_id = p.id
    WHERE p.id = $1
    GROUP BY p.total_score
  `, [playerId]);

  const stats = res.rows[0];
  const successRate = parseFloat(stats.success_rate) || 0;
  const solves = parseInt(stats.solves) || 0;
  const fails  = parseInt(stats.fails)  || 0;

  const model = genAI.getGenerativeModel({ model: 'gemini-pro' });
  const prompt = `
You are an adaptive CTF platform AI engine.

Player stats:
- Total score: ${stats.total_score}
- Challenges solved: ${solves}
- Wrong submissions: ${fails}
- Success rate: ${(successRate * 100).toFixed(1)}%

Based on this, respond in JSON only (no markdown, no explanation):
{
  "recommendedDifficulty": <1, 2, or 3>,
  "pointMultiplier": <0.8 to 1.5>,
  "message": "<short motivational message under 30 words>",
  "suggestedZone": "<crypto|web|forensics|database>"
}
`;

  const result = await model.generateContent(prompt);
  let text = result.response.text().trim();

  // Strip markdown fences if present
  text = text.replace(/```json|```/g, '').trim();

  try {
    return JSON.parse(text);
  } catch {
    return {
      recommendedDifficulty: 2,
      pointMultiplier: 1.0,
      message: 'Keep going — you are doing great!',
      suggestedZone: 'crypto',
    };
  }
}

/**
 * getPerformanceSummary — Gemini writes a personalized progress report.
 */
async function getPerformanceSummary(playerId) {
  const res = await pool.query(`
    SELECT
      p.username, p.total_score, p.tokens,
      COUNT(s.id) FILTER (WHERE s.is_correct) AS solves,
      COUNT(DISTINCT c.zone) AS zones_tried,
      MAX(c.difficulty) AS hardest_solved
    FROM players p
    LEFT JOIN submissions s ON s.player_id = p.id AND s.is_correct = true
    LEFT JOIN challenges c  ON c.id = s.challenge_id
    WHERE p.id = $1
    GROUP BY p.username, p.total_score, p.tokens
  `, [playerId]);

  const d = res.rows[0];
  const model = genAI.getGenerativeModel({ model: 'gemini-pro' });
  const prompt = `
Write a 3-sentence personalized performance summary for a CTF player:
- Username: ${d.username}
- Score: ${d.total_score}, Tokens: ${d.tokens}
- Challenges solved: ${d.solves}
- Zones tried: ${d.zones_tried}/4
- Hardest difficulty solved: ${d.hardest_solved}/3

Be encouraging and mention specific areas to improve. Under 60 words.
`;
  const result = await model.generateContent(prompt);
  return { summary: result.response.text() };
}

module.exports = { getHint, adjustDifficulty, getPerformanceSummary };