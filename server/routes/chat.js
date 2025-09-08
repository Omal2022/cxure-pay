import express from 'express';
import { db } from '../database.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

// Get messages for a transaction
router.get('/transaction/:id', authenticateToken, (req, res) => {
  try {
    const transactionId = req.params.id;
    
    // Verify user is part of this transaction
    const transactionStmt = db.prepare('SELECT * FROM transactions WHERE id = ? AND (buyer_id = ? OR seller_id = ?)');
    const transaction = transactionStmt.get(transactionId, req.user.userId, req.user.userId);

    if (!transaction) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Get messages
    const messagesStmt = db.prepare(`
      SELECT m.*, u.name as sender_name
      FROM messages m
      JOIN users u ON m.sender_id = u.id
      WHERE m.transaction_id = ?
      ORDER BY m.timestamp ASC
    `);
    
    const messages = messagesStmt.all(transactionId);
    res.json(messages);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

export default router;