import express from 'express';
import { db } from '../database.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

// Get user profile
router.get('/profile', authenticateToken, (req, res) => {
  try {
    const stmt = db.prepare('SELECT id, name, email, role, wallet_balance FROM users WHERE id = ?');
    const user = stmt.get(req.user.userId);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(user);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// Get user transactions
router.get('/transactions', authenticateToken, (req, res) => {
  try {
    const stmt = db.prepare(`
      SELECT t.*, 
             buyer.name as buyer_name,
             seller.name as seller_name
      FROM transactions t
      LEFT JOIN users buyer ON t.buyer_id = buyer.id
      LEFT JOIN users seller ON t.seller_id = seller.id
      WHERE t.buyer_id = ? OR t.seller_id = ?
      ORDER BY t.created_at DESC
    `);
    
    const transactions = stmt.all(req.user.userId, req.user.userId);
    res.json(transactions);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

// Simulate withdrawal
router.post('/withdraw', authenticateToken, (req, res) => {
  try {
    const { amount, method } = req.body; // method: 'nexiton' or 'bank'
    const userId = req.user.userId;

    // Get current balance
    const userStmt = db.prepare('SELECT wallet_balance FROM users WHERE id = ?');
    const user = userStmt.get(userId);

    if (!user || user.wallet_balance < amount) {
      return res.status(400).json({ error: 'Insufficient balance' });
    }

    // Calculate fee (bank has 2% fee, nexiton is free)
    const fee = method === 'bank' ? amount * 0.02 : 0;
    const finalAmount = amount - fee;

    // Update balance
    const updateStmt = db.prepare('UPDATE users SET wallet_balance = wallet_balance - ? WHERE id = ?');
    updateStmt.run(amount, userId);

    res.json({
      message: 'Withdrawal successful',
      amount: finalAmount,
      fee,
      method
    });
  } catch (error) {
    res.status(500).json({ error: 'Withdrawal failed' });
  }
});

export default router;