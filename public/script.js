const authPanel = document.getElementById('auth-panel');
const profilePanel = document.getElementById('profile-panel');
const createPostPanel = document.getElementById('create-post-panel');
const usersPanel = document.getElementById('users-panel');
const feedList = document.getElementById('feedList');
const suggestedUsers = document.getElementById('suggestedUsers');
const authMessage = document.getElementById('authMessage');
const postMessage = document.getElementById('postMessage');
const usernameInput = document.getElementById('username');
const displayNameInput = document.getElementById('displayName');
const bioInput = document.getElementById('bio');
const profileName = document.getElementById('profileName');
const profileUsername = document.getElementById('profileUsername');
const profileBio = document.getElementById('profileBio');
const profileFollowers = document.getElementById('profileFollowers');
const profileFollowing = document.getElementById('profileFollowing');
const postContent = document.getElementById('postContent');

let loggedInUser = null;
let viewedProfile = null;

const showMessage = (element, text, isError = false) => {
  element.textContent = text;
  element.style.color = isError ? '#dc2626' : '#374151';
};

const renderProfile = (profile, viewer) => {
  profileName.textContent = profile.displayName;
  profileUsername.textContent = `@${profile.username}`;
  profileBio.textContent = profile.bio || 'No bio yet.';
  profileFollowers.textContent = profile.followers.length;
  profileFollowing.textContent = profile.following.length;

  viewedProfile = profile.username;
  profilePanel.classList.remove('hidden');
  authPanel.classList.add('hidden');
  usersPanel.classList.remove('hidden');
  createPostPanel.classList.toggle('hidden', !viewer || viewer !== profile.username);
};

const loadProfile = async () => {
  const username = usernameInput.value.trim();
  if (!username) {
    return showMessage(authMessage, 'Enter a username to load a profile.', true);
  }

  const res = await fetch(`/api/profile/${encodeURIComponent(username)}`);
  const data = await res.json();

  if (!res.ok) {
    return showMessage(authMessage, data.error || 'Could not load profile.', true);
  }

  loggedInUser = data.username;
  renderProfile(data, data.username);
  showMessage(authMessage, `Logged in as ${loggedInUser}.`);
  refreshFeed();
  loadSuggestedUsers();
};

const register = async () => {
  const username = usernameInput.value.trim();
  const displayName = displayNameInput.value.trim();
  const bio = bioInput.value.trim();

  if (!username || !displayName) {
    return showMessage(authMessage, 'Username and display name are required.', true);
  }

  const res = await fetch('/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, displayName, bio }),
  });

  const data = await res.json();
  if (!res.ok) {
    return showMessage(authMessage, data.error || 'Registration failed.', true);
  }

  usernameInput.value = data.username;
  displayNameInput.value = '';
  bioInput.value = '';
  showMessage(authMessage, 'Profile created! You can now log in with your username.');
};

const createPost = async () => {
  const content = postContent.value.trim();
  if (!loggedInUser || !content) {
    return showMessage(postMessage, 'Write something before posting.', true);
  }

  const res = await fetch('/api/posts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: loggedInUser, content }),
  });

  const data = await res.json();
  if (!res.ok) {
    return showMessage(postMessage, data.error || 'Could not create post.', true);
  }

  postContent.value = '';
  showMessage(postMessage, 'Post published successfully.');
  refreshFeed();
};

const toggleLike = async (postId) => {
  if (!loggedInUser) return;

  const res = await fetch(`/api/posts/${postId}/like`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: loggedInUser }),
  });
  const data = await res.json();
  if (!res.ok) return;
  refreshFeed();
};

const submitComment = async (postId, textarea) => {
  const content = textarea.value.trim();
  if (!content || !loggedInUser) return;

  const res = await fetch(`/api/posts/${postId}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: loggedInUser, content }),
  });

  if (res.ok) {
    textarea.value = '';
    refreshFeed();
  }
};

const handleFollowChange = async (targetUsername) => {
  if (!loggedInUser || loggedInUser === targetUsername) return;
  const res = await fetch('/api/follow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ follower: loggedInUser, followee: targetUsername }),
  });
  if (res.ok) {
    refreshFeed();
    loadSuggestedUsers();
    if (viewedProfile === targetUsername) {
      viewUserProfile(targetUsername);
    }
  }
};

const createUserCard = (user) => {
  const card = document.createElement('div');
  card.className = 'user-card';

  const info = document.createElement('div');
  info.innerHTML = `<strong>${user.displayName}</strong><small>@${user.username}</small>`;

  const action = document.createElement('button');
  action.className = 'follow-btn secondary';
  action.textContent = user.isFollowing ? 'Unfollow' : 'Follow';
  action.onclick = () => handleFollowChange(user.username);

  const profileLink = document.createElement('button');
  profileLink.textContent = 'View Profile';
  profileLink.onclick = () => viewUserProfile(user.username);

  const actionRow = document.createElement('div');
  actionRow.className = 'comment-row';
  actionRow.appendChild(action);
  actionRow.appendChild(profileLink);

  card.appendChild(info);
  card.appendChild(actionRow);
  return card;
};

const loadSuggestedUsers = async () => {
  if (!loggedInUser) return;
  const res = await fetch('/api/users');
  const users = await res.json();
  suggestedUsers.innerHTML = '';

  const enriched = await Promise.all(
    users.map(async (user) => {
      if (user.username === loggedInUser) return null;
      const profile = await fetch(`/api/profile/${encodeURIComponent(user.username)}?viewer=${encodeURIComponent(loggedInUser)}`)
        .then((r) => r.json());
      return { ...user, isFollowing: profile.isFollowing };
    })
  );

  enriched.filter(Boolean).forEach((user) => {
    suggestedUsers.appendChild(createUserCard(user));
  });
};

const viewUserProfile = async (username) => {
  const res = await fetch(`/api/profile/${encodeURIComponent(username)}${loggedInUser ? `?viewer=${encodeURIComponent(loggedInUser)}` : ''}`);
  const profile = await res.json();
  if (!res.ok) return;
  renderProfile(profile, loggedInUser === username ? username : null);
};

const renderFeed = async (posts) => {
  feedList.innerHTML = '';

  for (const post of posts) {
    const item = document.createElement('article');
    item.className = 'feed-item';

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.innerHTML = `<span>${post.displayName || post.author}</span><span>${new Date(post.createdAt).toLocaleString()}</span>`;

    const content = document.createElement('p');
    content.textContent = post.content;

    const actionRow = document.createElement('div');
    actionRow.className = 'post-actions';

    const likeButton = document.createElement('button');
    likeButton.textContent = `Like (${post.likes})`;
    likeButton.onclick = () => toggleLike(post.id);

    const viewProfileBtn = document.createElement('button');
    viewProfileBtn.className = 'secondary';
    viewProfileBtn.textContent = `View @${post.author}`;
    viewProfileBtn.onclick = () => viewUserProfile(post.author);

    const commentButton = document.createElement('button');
    commentButton.className = 'secondary';
    commentButton.textContent = `Comments (${post.comments})`;
    commentButton.onclick = () => {
      const comms = item.querySelector('.comment-list');
      comms.classList.toggle('hidden');
    };

    actionRow.appendChild(likeButton);
    actionRow.appendChild(viewProfileBtn);
    actionRow.appendChild(commentButton);

    item.appendChild(meta);
    item.appendChild(content);
    item.appendChild(actionRow);

    const commentSection = document.createElement('div');
    commentSection.className = 'comment-section';

    const commentForm = document.createElement('div');
    commentForm.className = 'comment-form';
    commentForm.innerHTML = `
      <textarea placeholder="Add a comment..."></textarea>
      <button type="button">Submit Comment</button>
    `;
    const textarea = commentForm.querySelector('textarea');
    const submitButton = commentForm.querySelector('button');
    submitButton.onclick = () => submitComment(post.id, textarea);

    const commentList = document.createElement('div');
    commentList.className = 'comment-list hidden';

    const comments = await fetch(`/api/posts/${post.id}/comments`).then((r) => r.json());
    comments.forEach((comment) => {
      const card = document.createElement('article');
      card.className = 'comment-card';
      card.innerHTML = `
        <div class="meta"><span>${comment.author}</span><span>${new Date(comment.createdAt).toLocaleString()}</span></div>
        <p>${comment.content}</p>
      `;
      commentList.appendChild(card);
    });

    commentSection.appendChild(commentForm);
    commentSection.appendChild(commentList);
    item.appendChild(commentSection);
    feedList.appendChild(item);
  }
};

const refreshFeed = async () => {
  const feedUrl = loggedInUser ? `/api/feed?username=${encodeURIComponent(loggedInUser)}` : '/api/feed';
  const data = await fetch(feedUrl).then((res) => res.json());
  if (!Array.isArray(data)) return;
  renderFeed(data);
};

const initListeners = () => {
  document.getElementById('loadProfileBtn').onclick = loadProfile;
  document.getElementById('registerBtn').onclick = register;
  document.getElementById('publishPostBtn').onclick = createPost;
  document.getElementById('refreshFeedBtn').onclick = refreshFeed;
};

initListeners();
refreshFeed();
