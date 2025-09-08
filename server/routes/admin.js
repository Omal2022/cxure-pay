import express from 'express';
import { db } from '../database.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

// Add funds to user wallet
router.post('/add-funds', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { userId, amount } = req.body;

    const stmt = db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?');
    const result = stmt.run(amount, userId);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ message: 'Funds added successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to add funds' });
  }
});

// Get all users
router.get('/users', authenticateToken, requireAdmin, (req, res) => {
  try {
    const stmt = db.prepare('SELECT id, name, email, role, wallet_balance, created_at FROM users');
    const users = stmt.all();
    res.json(users);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// Get all escrow accounts
router.get('/escrow', authenticateToken, requireAdmin, (req, res) => {
  try {
    const stmt = db.prepare(`
      SELECT e.*, t.title as transaction_title, t.category,
             buyer.name as buyer_name, seller.name as seller_name
      FROM escrow_accounts e
      JOIN transactions t ON e.transaction_id = t.id
      LEFT JOIN users buyer ON t.buyer_id = buyer.id
      LEFT JOIN users seller ON t.seller_id = seller.id
      ORDER BY e.created_at DESC
    `);
    
    const escrowAccounts = stmt.all();
    res.json(escrowAccounts);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch escrow accounts' });
  }
});

// Resolve dispute (release or refund)
router.post('/resolve-dispute', authenticateToken, requireAdmin, (req, res) => {
  try {
    const { transactionId, action } = req.body; // action: 'release' or 'refund'

    db.serialize(() => {
      // Get transaction
      const transactionStmt = db.prepare('SELECT * FROM transactions WHERE id = ?');
      const transaction = transactionStmt.get(transactionId);

      if (!transaction) {
        return res.status(404).json({ error: 'Transaction not found' });
      }

      if (action === 'release' && transaction.seller_id) {
        // Release to seller
        const updateSellerStmt = db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?');
        updateSellerStmt.run(transaction.escrow_balance, transaction.seller_id);
      } else if (action === 'refund') {
        // Refund to buyer
        const updateBuyerStmt = db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?');
        updateBuyerStmt.run(transaction.escrow_balance, transaction.buyer_id);
      }

      // Update transaction
      const updateTransactionStmt = db.prepare('UPDATE transactions SET status = ?, escrow_balance = 0 WHERE id = ?');
      updateTransactionStmt.run(action === 'release' ? 'completed' : 'refunded', transactionId);

      // Update escrow
      const updateEscrowStmt = db.prepare('UPDATE escrow_accounts SET status = ?, released_at = datetime("now") WHERE transaction_id = ?');
      updateEscrowStmt.run(action === 'release' ? 'released' : 'refunded', transactionId);

      res.json({ message: `Dispute resolved: ${action}` });
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to resolve dispute' });
  }
});

export default router;