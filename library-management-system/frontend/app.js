const GATEWAY_URL = window.GATEWAY_URL || 'http://localhost:8080';

async function loadBooks() {
  const res = await fetch(`${GATEWAY_URL}/api/books`);
  const books = await res.json();
  document.getElementById('books').innerHTML = books.map(b => `
    <div class="row">
      <strong>#${b.id} ${b.title}</strong> by ${b.author}
      <span>Available: ${b.available_copies}/${b.total_copies}</span>
    </div>
  `).join('') || '<p>No books yet.</p>';
}

async function addBook() {
  const title = document.getElementById('title').value;
  const author = document.getElementById('author').value;
  const isbn = document.getElementById('isbn').value;
  const total_copies = parseInt(document.getElementById('copies').value) || 1;
  await fetch(`${GATEWAY_URL}/api/books`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, author, isbn, total_copies })
  });
  document.getElementById('title').value = '';
  document.getElementById('author').value = '';
  document.getElementById('isbn').value = '';
  loadBooks();
}

async function loadMembers() {
  const res = await fetch(`${GATEWAY_URL}/api/members`);
  const members = await res.json();
  document.getElementById('members').innerHTML = members.map(m => `
    <div class="row"><strong>#${m.id} ${m.name}</strong> ${m.email || ''}</div>
  `).join('') || '<p>No members yet.</p>';
}

async function addMember() {
  const name = document.getElementById('memberName').value;
  const email = document.getElementById('memberEmail').value;
  await fetch(`${GATEWAY_URL}/api/members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email })
  });
  document.getElementById('memberName').value = '';
  document.getElementById('memberEmail').value = '';
  loadMembers();
}

async function borrowBook() {
  const member_id = parseInt(document.getElementById('borrowMemberId').value);
  const book_id = parseInt(document.getElementById('borrowBookId').value);
  const book_title = document.getElementById('borrowBookTitle').value;
  await fetch(`${GATEWAY_URL}/api/borrow`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ member_id, book_id, book_title })
  });
  // Decrease availability in catalog
  await fetch(`${GATEWAY_URL}/api/books/${book_id}/availability`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ delta: -1 })
  });
  loadRecords();
  loadBooks();
}

async function loadRecords() {
  const res = await fetch(`${GATEWAY_URL}/api/borrow`);
  const records = await res.json();
  document.getElementById('records').innerHTML = records.map(r => `
    <div class="row">
      <strong>${r.book_title}</strong> - Member #${r.member_id}
      <span>${r.returned_at ? 'Returned' : 'Borrowed: ' + new Date(r.borrowed_at).toLocaleDateString()}</span>
    </div>
  `).join('') || '<p>No borrow records yet.</p>';
}

loadBooks();
loadMembers();
loadRecords();
