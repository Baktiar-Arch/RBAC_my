/* eslint-disable unicorn/prefer-module */
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./database');
const { authenticateToken, authorizeRole } = require('./middleware/auth');

const app = express();
app.use(cors());
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET;

//   AUTHENTICATION

// REGISTER USER (default: role = user)
app.post('/auth/register', (req, res) => {
    const { username, password } = req.body;

    if (!username || !password || password.length < 6) {
        return res.status(400).json({ error: 'Username dan password minimal 6 karakter' });
    }
    bcrypt.hash(password, 10, (err, hashedPassword) => {
        if (err) return res.status(500).json({ error: err.message });
        const sql = `INSERT INTO users (username, password, role) VALUES (?, ?, ?)`;
        const params = [username.toLowerCase(), hashedPassword, 'user'];

        db.run(sql, params, function (err) {
            if (err) {
                if (err.message.includes('UNIQUE')) {
                    return res.status(409).json({ error: 'Username sudah digunakan' });
                }
                return res.status(500).json({ error: err.message });
            }
            res.status(201).json({ message: 'Registrasi user berhasil', userId: this.lastID });
        });
    });
});

// REGISTER ADMIN (khusus development)
app.post('/auth/register-admin', (req, res) => {
    const { username, password } = req.body;

    if (!username || !password || password.length < 6) {
        return res.status(400).json({ error: 'Username dan password minimal 6 karakter' });
    }

    bcrypt.hash(password, 10, (err, hashedPassword) => {
        if (err) return res.status(500).json({ error: err.message });
        const sql = `INSERT INTO users (username, password, role) VALUES (?, ?, ?)`;
        const params = [username.toLowerCase(), hashedPassword, 'admin'];

        db.run(sql, params, function (err) {
            if (err) {
                if (err.message.includes('UNIQUE')) {
                    return res.status(409).json({ error: 'Username admin sudah ada' });
                }
                return res.status(500).json({ error: err.message });
            }
            res.status(201).json({ message: 'Admin berhasil dibuat', userId: this.lastID });
        });
    });
});

// LOGIN
app.post('/auth/login', (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ error: 'Username dan password wajib diisi' });
    }

    const sql = "SELECT * FROM users WHERE username = ?";
    db.get(sql, [username.toLowerCase()], (err, user) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!user) return res.status(401).json({ error: 'User tidak ditemukan' });

        bcrypt.compare(password, user.password, (err, isMatch) => {
            if (err) return res.status(500).json({ error: err.message });
            if (!isMatch) return res.status(401).json({ error: 'Password salah' });

            const payload = {
                user: {
                    id: user.id,
                    username: user.username,
                    role: user.role
                }
            };

            jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' }, (err, token) => {
                if (err) return res.status(500).json({ error: err.message });
                res.json({ message: 'Login berhasil', token });
            });
        });
    });
});

// GET all movies
app.get('/movies', (_req, res) => {
    db.all('SELECT * FROM movies', [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

// CREATE movie (login saja)
app.post('/movies', authenticateToken, (req, res) => {
    const { title, director } = req.body;

    if (!title || !director) {
        return res.status(400).json({ error: 'Title dan director wajib diisi' });
    }

    const sql = 'INSERT INTO movies (title, director) VALUES (?, ?)';
    db.run(sql, [title, director], function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ message: 'Movie added', movieId: this.lastID });
    });
});

// UPDATE movie (hanya admin)
app.put('/movies/:id', [authenticateToken, authorizeRole('admin')], (req, res) => {
    const { id } = req.params;
    const { title, director } = req.body;

    const sql = 'UPDATE movies SET title = ?, director = ? WHERE id = ?';
    db.run(sql, [title, director, id], function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Movie updated', changes: this.changes });
    });
});

// DELETE movie (hanya admin)
app.delete('/movies/:id', [authenticateToken, authorizeRole('admin')], (req, res) => {
    const { id } = req.params;

    db.run('DELETE FROM movies WHERE id = ?', [id], function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.status(204).send();
    });
});

// GET all directors
app.get('/directors', (_req, res) => {
    db.all('SELECT * FROM directors', [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

// CREATE director (login)
app.post('/directors', authenticateToken, (req, res) => {
    const { name } = req.body;

    if (!name) return res.status(400).json({ error: 'Nama wajib diisi' });

    const sql = 'INSERT INTO directors (name) VALUES (?)';
    db.run(sql, [name], function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ message: 'Director added', directorId: this.lastID });
    });
});

// UPDATE director (admin only)
app.put('/directors/:id', [authenticateToken, authorizeRole('admin')], (req, res) => {
    const { name } = req.body;

    const sql = 'UPDATE directors SET name = ? WHERE id = ?';
    db.run(sql, [name, req.params.id], function (err) {
        if (err) return res.status(500).json({ error: err.message });
        if (this.changes === 0) return res.status(404).json({ error: 'Director tidak ditemukan' });
        res.json({ message: 'Director updated' });
    });
});

// DELETE director (admin only)
app.delete('/directors/:id', [authenticateToken, authorizeRole('admin')], (req, res) => {
    db.run('DELETE FROM directors WHERE id = ?', [req.params.id], function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.status(204).send();
    });
});

// START SERVER
const PORT = process.env.PORT || 3300;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));