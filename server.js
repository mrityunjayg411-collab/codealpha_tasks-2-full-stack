const express = require('express');
const path = require('path');
const db = require('./db');

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/users', async (req, res) => {
  try {
    const users = await db.all('SELECT id, username, displayName, bio FROM users ORDER BY username');
    res.json(users);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/register', async (req, res) => {
  const { username, displayName, bio } = req.body;
  if (!username || !displayName) {
    return res.status(400).json({ error: 'Username and display name are required.' });
  }

  try {
    const user = await db.get('SELECT id FROM users WHERE username = ?', [username]);
    if (user) {
      return res.status(409).json({ error: 'Username already exists.' });
    }

    const created = await db.run(
      'INSERT INTO users (username, displayName, bio) VALUES (?, ?, ?)',
      [username, displayName, bio || '']
    );

    res.json({ id: created.lastID, username, displayName, bio: bio || '' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/profile/:username', async (req, res) => {
  const { username } = req.params;
  try {
    const user = await db.get('SELECT id, username, displayName, bio FROM users WHERE username = ?', [username]);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const followers = await db.all(
      `SELECT u.username FROM follows f JOIN users u ON f.followerId = u.id WHERE f.followeeId = ?`,
      [user.id]
    );
    const following = await db.all(
      `SELECT u.username FROM follows f JOIN users u ON f.followeeId = u.id WHERE f.followerId = ?`,
      [user.id]
    );

    let isFollowing = false;
    if (req.query.viewer) {
      const viewer = await db.get('SELECT id FROM users WHERE username = ?', [req.query.viewer]);
      if (viewer) {
        const followRow = await db.get(
          'SELECT id FROM follows WHERE followerId = ? AND followeeId = ?',
          [viewer.id, user.id]
        );
        isFollowing = Boolean(followRow);
      }
    }

    res.json({
      ...user,
      followers: followers.map((row) => row.username),
      following: following.map((row) => row.username),
      isFollowing,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/posts', async (req, res) => {
  try {
    const rows = await db.all(
      `SELECT p.id, p.content, p.createdAt, u.username AS author, u.displayName
       FROM posts p
       JOIN users u ON p.authorId = u.id
       ORDER BY p.createdAt DESC`
    );
    const posts = await Promise.all(
      rows.map(async (post) => {
        const likes = await db.get('SELECT COUNT(*) AS count FROM likes WHERE postId = ?', [post.id]);
        const comments = await db.get('SELECT COUNT(*) AS count FROM comments WHERE postId = ?', [post.id]);
        return {
          ...post,
          likes: likes.count,
          comments: comments.count,
        };
      })
    );
    res.json(posts);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/posts', async (req, res) => {
  const { username, content } = req.body;
  if (!username || !content) return res.status(400).json({ error: 'Username and content are required.' });

  try {
    const author = await db.get('SELECT id FROM users WHERE username = ?', [username]);
    if (!author) return res.status(404).json({ error: 'Author not found.' });

    const result = await db.run(
      'INSERT INTO posts (authorId, content) VALUES (?, ?)',
      [author.id, content]
    );
    res.json({ id: result.lastID, author: username, content, createdAt: new Date().toISOString() });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/posts/:postId/comments', async (req, res) => {
  const { postId } = req.params;
  try {
    const comments = await db.all(
      `SELECT c.id, c.content, c.createdAt, u.username AS author
       FROM comments c
       JOIN users u ON c.authorId = u.id
       WHERE c.postId = ?
       ORDER BY c.createdAt ASC`,
      [postId]
    );
    res.json(comments);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/posts/:postId/comments', async (req, res) => {
  const { postId } = req.params;
  const { username, content } = req.body;
  if (!username || !content) return res.status(400).json({ error: 'Username and comment content are required.' });

  try {
    const user = await db.get('SELECT id FROM users WHERE username = ?', [username]);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    await db.get('SELECT id FROM posts WHERE id = ?', [postId]);
    await db.run('INSERT INTO comments (postId, authorId, content) VALUES (?, ?, ?)', [postId, user.id, content]);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/posts/:postId/like', async (req, res) => {
  const { postId } = req.params;
  const { username } = req.body;
  if (!username) return res.status(400).json({ error: 'Username is required.' });

  try {
    const user = await db.get('SELECT id FROM users WHERE username = ?', [username]);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const like = await db.get('SELECT id FROM likes WHERE postId = ? AND userId = ?', [postId, user.id]);
    if (like) {
      await db.run('DELETE FROM likes WHERE id = ?', [like.id]);
    } else {
      await db.run('INSERT INTO likes (postId, userId) VALUES (?, ?)', [postId, user.id]);
    }

    const count = await db.get('SELECT COUNT(*) AS count FROM likes WHERE postId = ?', [postId]);
    res.json({ likes: count.count });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/follow', async (req, res) => {
  const { follower, followee } = req.body;
  if (!follower || !followee) return res.status(400).json({ error: 'Follower and followee are required.' });
  if (follower === followee) return res.status(400).json({ error: 'You cannot follow yourself.' });

  try {
    const followerUser = await db.get('SELECT id FROM users WHERE username = ?', [follower]);
    const followeeUser = await db.get('SELECT id FROM users WHERE username = ?', [followee]);
    if (!followerUser || !followeeUser) return res.status(404).json({ error: 'User not found.' });

    const existing = await db.get(
      'SELECT id FROM follows WHERE followerId = ? AND followeeId = ?',
      [followerUser.id, followeeUser.id]
    );
    if (existing) {
      await db.run('DELETE FROM follows WHERE id = ?', [existing.id]);
      return res.json({ following: false });
    }

    await db.run('INSERT INTO follows (followerId, followeeId) VALUES (?, ?)', [followerUser.id, followeeUser.id]);
    res.json({ following: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/feed', async (req, res) => {
  try {
    let rows;
    if (req.query.username) {
      rows = await db.all(
        `SELECT p.id, p.content, p.createdAt, u.username AS author, u.displayName
         FROM posts p
         JOIN users u ON p.authorId = u.id
         WHERE p.authorId IN (
           SELECT followeeId FROM follows f JOIN users u2 ON f.followerId = u2.id WHERE u2.username = ?
         )
         OR p.authorId = (SELECT id FROM users WHERE username = ?)
         ORDER BY p.createdAt DESC`,
        [req.query.username, req.query.username]
      );
    } else {
      rows = await db.all(
        `SELECT p.id, p.content, p.createdAt, u.username AS author, u.displayName
         FROM posts p
         JOIN users u ON p.authorId = u.id
         ORDER BY p.createdAt DESC`
      );
    }

    const posts = await Promise.all(
      rows.map(async (post) => {
        const likes = await db.get('SELECT COUNT(*) AS count FROM likes WHERE postId = ?', [post.id]);
        const comments = await db.get('SELECT COUNT(*) AS count FROM comments WHERE postId = ?', [post.id]);
        return {
          ...post,
          likes: likes.count,
          comments: comments.count,
        };
      })
    );
    res.json(posts);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(port, () => {
  db.init();
  console.log(`Social media app listening on http://localhost:${port}`);
});
