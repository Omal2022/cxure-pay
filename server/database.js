import sqlite3 from 'sqlite3';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dbPath = join(__dirname, 'curepay.db');

export const db = new sqlite3.Database(dbPath);

export const initializeDatabase = () => {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      // Users table
      db.run(`
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT UNIQUE NOT NULL,
          password TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'buyer',
          wallet_balance DECIMAL(10,2) DEFAULT 0.00,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Transactions table
      db.run(`
        CREATE TABLE IF NOT EXISTS transactions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          buyer_id INTEGER NOT NULL,
          seller_id INTEGER,
          category TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT,
          amount DECIMAL(10,2) NOT NULL,
          status TEXT DEFAULT 'pending',
          escrow_balance DECIMAL(10,2) DEFAULT 0.00,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (buyer_id) REFERENCES users (id),
          FOREIGN KEY (seller_id) REFERENCES users (id)
        )
      `);

      // Milestones table (for freelancing)
      db.run(`
        CREATE TABLE IF NOT EXISTS milestones (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          transaction_id INTEGER NOT NULL,
          title TEXT NOT NULL,
          description TEXT,
          amount DECIMAL(10,2) NOT NULL,
          status TEXT DEFAULT 'pending',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (transaction_id) REFERENCES transactions (id)
        )
      `);

      // Messages table
      db.run(`
        CREATE TABLE IF NOT EXISTS messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          transaction_id INTEGER NOT NULL,
          sender_id INTEGER NOT NULL,
          message TEXT NOT NULL,
          timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (transaction_id) REFERENCES transactions (id),
          FOREIGN KEY (sender_id) REFERENCES users (id)
        )
      `);

      // Escrow accounts table
      db.run(`
        CREATE TABLE IF NOT EXISTS escrow_accounts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          transaction_id INTEGER NOT NULL,
          amount DECIMAL(10,2) NOT NULL,
          status TEXT DEFAULT 'locked',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          released_at DATETIME,
          FOREIGN KEY (transaction_id) REFERENCES transactions (id)
        )
      `);

      // Create admin user
      db.run(`
        INSERT OR IGNORE INTO users (name, email, password, role, wallet_balance)
        VALUES ('Admin', 'admin@curepay.com', '$2a$10$xyz', 'admin', 10000.00)
      `, (err) => {
        if (err && !err.message.includes('UNIQUE constraint failed')) {
          reject(err);
        } else {
          resolve();
        }
      });
    });
  });
};