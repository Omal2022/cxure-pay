import express from 'express';
import { db } from '../database.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

// Create transaction
router.post('/', authenticateToken, (req, res) => {
  try {
    const { category, title, description, amount, milestones } = req.body;
    const buyerId = req.user.userId;

    // Check buyer balance
    const userStmt = db.prepare('SELECT wallet_balance FROM users WHERE id = ?');
    const buyer = userStmt.get(buyerId);

    if (!buyer || buyer.wallet_balance < amount) {
      return res.status(400).json({ error: 'Insufficient balance' });
    }

    db.serialize(() => {
      // Create transaction
      const transactionStmt = db.prepare(`
        INSERT INTO transactions (buyer_id, category, title, description, amount, escrow_balance)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      const result = transactionStmt.run(buyerId, category, title, description, amount, amount);
      const transactionId = result.lastInsertRowid;

      // Lock funds in escrow
      const escrowStmt = db.prepare(`
        INSERT INTO escrow_accounts (transaction_id, amount)
        VALUES (?, ?)
      `);
      escrowStmt.run(transactionId, amount);

      // Deduct from buyer wallet
      const updateWalletStmt = db.prepare('UPDATE users SET wallet_balance = wallet_balance - ? WHERE id = ?');
      updateWalletStmt.run(amount, buyerId);

      // Create milestones if freelancing
      if (category === 'freelancing' && milestones) {
        const milestoneStmt = db.prepare(`
          INSERT INTO milestones (transaction_id, title, description, amount)
          VALUES (?, ?, ?, ?)
        `);
        milestones.forEach(milestone => {
          milestoneStmt.run(transactionId, milestone.title, milestone.description, milestone.amount);
        });
      }

      res.status(201).json({
        message: 'Transaction created successfully',
        transactionId
      });
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create transaction' });
  }
});

// Get transaction details
router.get('/:id', authenticateToken, (req, res) => {
  try {
    const transactionStmt = db.prepare(`
      SELECT t.*, 
             buyer.name as buyer_name,
             seller.name as seller_name
      FROM transactions t
      LEFT JOIN users buyer ON t.buyer_id = buyer.id
      LEFT JOIN users seller ON t.seller_id = seller.id
      WHERE t.id = ?
    `);
    const transaction = transactionStmt.get(req.params.id);

    if (!transaction) {
      return res.status(404).json({ error: 'Transaction not found' });
    }

    // Get milestones if freelancing
    if (transaction.category === 'freelancing') {
      const milestonesStmt = db.prepare('SELECT * FROM milestones WHERE transaction_id = ?');
      transaction.milestones = milestonesStmt.all(req.params.id);
    }

    res.json(transaction);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch transaction' });
  }
});

// Accept transaction (seller)
router.post('/:id/accept', authenticateToken, (req, res) => {
  try {
    const transactionId = req.params.id;
    const sellerId = req.user.userId;

    const stmt = db.prepare('UPDATE transactions SET seller_id = ?, status = ? WHERE id = ? AND status = ?');
    const result = stmt.run(sellerId, 'accepted', transactionId, 'pending');

    if (result.changes === 0) {
      return res.status(400).json({ error: 'Cannot accept this transaction' });
    }

    res.json({ message: 'Transaction accepted successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to accept transaction' });
  }
});

// Release funds (buyer)
router.post('/:id/release', authenticateToken, (req, res) => {
  try {
    const transactionId = req.params.id;
    const buyerId = req.user.userId;

    db.serialize(() => {
      // Get transaction
      const transactionStmt = db.prepare('SELECT * FROM transactions WHERE id = ? AND buyer_id = ?');
      const transaction = transactionStmt.get(transactionId, buyerId);

      if (!transaction || !transaction.seller_id) {
        return res.status(400).json({ error: 'Cannot release funds for this transaction' });
      }

      // Release escrow funds to seller
      const updateSellerStmt = db.prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?');
      updateSellerStmt.run(transaction.escrow_balance, transaction.seller_id);

      // Update transaction
      const updateTransactionStmt = db.prepare('UPDATE transactions SET status = ?, escrow_balance = 0 WHERE id = ?');
      updateTransactionStmt.run('completed', transactionId);

      // Update escrow account
      const updateEscrowStmt = db.prepare('UPDATE escrow_accounts SET status = ?, released_at = datetime("now") WHERE transaction_id = ?');
      updateEscrowStmt.run('released', transactionId);

      res.json({ message: 'Funds released successfully' });
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to release funds' });
  }
});

// Get all pending transactions (marketplace)
router.get('/', authenticateToken, (req, res) => {
  try {
    const stmt = db.prepare(`
      SELECT t.*, buyer.name as buyer_name
      FROM transactions t
      LEFT JOIN users buyer ON t.buyer_id = buyer.id
      WHERE t.status = 'pending' AND t.seller_id IS NULL
      ORDER BY t.created_at DESC
    `);
    
    const transactions = stmt.all();
    res.json(transactions);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

export default router;